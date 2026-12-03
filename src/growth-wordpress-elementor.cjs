'use strict';
// Links on Elementor pages (owner 2026-12-03: "ja" to the next step). Elementor keeps the page in the post meta
// `_elementor_data` (JSON); post_content is only a fallback copy. A link is placed inside one Text Editor widget, as an
// exact text operation on that stored JSON string: the anchor in its escaped JSON form is replaced by the escaped link.
// Nothing else in the JSON is re-encoded, so the before/after SHA-256 of the whole meta value is exact and the plugin
// can compare-and-swap it. The escaping is PHP json_encode's default (what Elementor uses via wp_json_encode).
const {createHash}=require('node:crypto');
const {parseFragment}=require('parse5');

// PHP json_encode($s) without flags, minus the surrounding quotes: \" \\ \/ \b \f \n \r \t, other control characters and
// every non-ASCII UTF-16 unit as lowercase \uXXXX. DEL (0x7f) stays as it is.
function phpJsonEscape(value){
 let out='';
 for(let i=0;i<value.length;i++){
  const c=value.charCodeAt(i);
  if(c===0x22)out+='\\"';else if(c===0x5c)out+='\\\\';else if(c===0x2f)out+='\\/';
  else if(c===0x08)out+='\\b';else if(c===0x0c)out+='\\f';else if(c===0x0a)out+='\\n';else if(c===0x0d)out+='\\r';else if(c===0x09)out+='\\t';
  else if(c<0x20||c>0x7f)out+='\\u'+c.toString(16).padStart(4,'0');
  else out+=value[i];
 }
 return out;
}

const escapeHtml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function textEditorWidgets(elements,found=[]){
 for(const el of Array.isArray(elements)?elements:[]){
  if(el&&el.elType==='widget'&&el.widgetType==='text-editor'&&typeof el.settings?.editor==='string')found.push(el);
  if(el&&Array.isArray(el.elements))textEditorWidgets(el.elements,found);
 }
 return found;
}

// Where in the widget HTML the reviewed paragraph sits as plain text (no markup inside, not inside a link).
function paragraphOffset(html,paragraph){
 const forms=[...new Set([paragraph,paragraph.replace(/(\p{L})’(?=\p{L})/gu,"$1'")])].map(escapeHtml);
 const hits=[];
 for(const form of forms){
  let at=html.indexOf(form);
  while(at!==-1){hits.push({at,form});at=html.indexOf(form,at+1)}
 }
 if(hits.length!==1)return null;
 const {at,form}=hits[0];
 const before=html.slice(0,at);
 const lastOpen=before.lastIndexOf('<a'),lastClose=before.lastIndexOf('</a>');
 if(lastOpen>lastClose&&/^<a[\s>]/i.test(before.slice(lastOpen)))return null;
 // The paragraph must be a whole block: start after a tag or line start, end before a tag or line end.
 if(!/(^|>|\n)\s*$/.test(before)||!/^\s*(<|\n|$)/.test(html.slice(at+form.length)))return null;
 return {at,form};
}

// post: {id,link,type,status,modified_gmt,elementor_data}. Returns the same shape as prepareWordPressLink.
function prepareElementorLink(post,proposal,origin,{fingerprint}){
 const source=new URL(proposal.source),target=new URL(proposal.target);
 if(source.origin!==origin||target.origin!==origin||source.href===target.href||target.username||target.password||target.hash||
    target.href!==proposal.target)throw Error('WORDPRESS_LINK_SCOPE');
 const data=post.elementor_data;
 if(typeof data!=='string'||Buffer.byteLength(data)>2*1024*1024)throw Error('WORDPRESS_LINK_ELEMENTOR_UNSUPPORTED');
 const revision=fingerprint({...post,content:{raw:data}},proposal.source);
 if(!revision.valid||!['page','post'].includes(post.type)||revision.status!=='publish')throw Error('WORDPRESS_LINK_ELEMENTOR_UNSUPPORTED');
 let tree;
 try{tree=JSON.parse(data)}catch{throw Error('WORDPRESS_LINK_ELEMENTOR_UNSUPPORTED')}
 const anchor=escapeHtml(proposal.anchor||'');
 if(!anchor||proposal.paragraph.split(proposal.anchor).length!==2||/[[\]]/.test(proposal.paragraph))throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 const matches=[];
 for(const widget of textEditorWidgets(tree)){
  const html=widget.settings.editor;
  if(html.includes('href="'+escapeHtml(proposal.target).replaceAll('"','&quot;')+'"'))throw Error('WORDPRESS_LINK_ALREADY_LINKED');
  const hit=paragraphOffset(html,proposal.paragraph);
  if(hit)matches.push({widget,html,...hit});
 }
 if(matches.length!==1)throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 const {widget,html,at,form}=matches[0];
 if(form.split(anchor).length!==2)throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 const inField=at+form.indexOf(anchor);
 // Locate this widget's stored value in the raw JSON. It must be stored with PHP's default escaping, exactly once.
 const key='"editor":"'+phpJsonEscape(html)+'"';
 const first=data.indexOf(key);
 if(first===-1||data.indexOf(key,first+1)!==-1)throw Error('WORDPRESS_LINK_ELEMENTOR_FORMAT');
 const charOffset=first+'"editor":"'.length+phpJsonEscape(html.slice(0,inField)).length;
 const expected=phpJsonEscape(anchor);
 if(data.slice(charOffset,charOffset+expected.length)!==expected)throw Error('WORDPRESS_LINK_ELEMENTOR_FORMAT');
 const href=escapeHtml(proposal.target).replaceAll('"','&quot;');
 const replacement=phpJsonEscape('<a href="'+href+'">'+anchor+'</a>');
 const updated=data.slice(0,charOffset)+replacement+data.slice(charOffset+expected.length);
 // The result must still be valid JSON, with only this widget's text changed and the link around the anchor.
 let check;
 try{check=JSON.parse(updated)}catch{throw Error('WORDPRESS_LINK_ELEMENTOR_FORMAT')}
 const changed=textEditorWidgets(check).find(w=>w.id===widget.id);
 const children=changed?parseFragment(changed.settings.editor.slice(at,at+form.length+replacement.length-expected.length)).childNodes:[];
 const link=children.find(node=>node.tagName==='a');
 if(!changed||link?.attrs.find(a=>a.name==='href')?.value!==proposal.target||link.childNodes.map(n=>n.value).join('')!==proposal.anchor)
  throw Error('WORDPRESS_LINK_ELEMENTOR_FORMAT');
 return {backup:{revision,raw:data,builder:'elementor',widget_id:widget.id},updated_raw:updated,
  offset:Buffer.byteLength(data.slice(0,charOffset)),anchor_html:anchor,
  updated_sha256:createHash('sha256').update(updated).digest('hex')};
}

module.exports={phpJsonEscape,prepareElementorLink,textEditorWidgets};
