'use strict';
const crypto=require('node:crypto');
const {ownerSessionValid}=require('./owner-session.cjs');
const digest=token=>crypto.createHash('sha256').update(token).digest('hex');
const validId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validHost=value=>typeof value==='string'&&value.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value);
function seal(token,text){
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',Buffer.from(token,'hex'),iv);
  return Buffer.concat([iv,cipher.update(text,'utf8'),cipher.final(),cipher.getAuthTag()]);
}
function open(token,bytes){
  const cipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(token,'hex'),bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');
}
function register(app,pool,key){
  const headers=(req,res,next)=>{
    res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"});
    next();
  };
  const guard=(req,res,next)=>{
    if(!ownerSessionValid(req,key))return res.sendStatus(404);
    if(!req.is('application/json')||req.get('sec-fetch-site')!=='same-origin'||req.get('x-cs-share')!=='1')return res.sendStatus(403);
    next();
  };
  app.post('/api/owner/cro-share',headers,guard,require('express').json({limit:'96kb'}),async(req,res)=>{
    const {op,site,text,digest:id}=req.body||{};
    if(!validHost(site)||!['create','status','revoke'].includes(op))return res.sendStatus(400);
    if(op==='revoke'&&!validId(id))return res.sendStatus(400);
    if(op==='create'&&(typeof text!=='string'||!text.trim()||text.length>32000||
      /@|\b(?:bearer\s+|password|api[_ -]?key|access[_ -]?token|gf_admin|sk-[a-z0-9_-]{12,})|\d{9,}|[?&]\w+=/i.test(text)))return res.sendStatus(400);
    try{
      await pool.query('CREATE TABLE IF NOT EXISTS cs_cro_shares (site text PRIMARY KEY,digest text UNIQUE NOT NULL,payload bytea NOT NULL,expires timestamptz NOT NULL)');
      await pool.query('DELETE FROM cs_cro_shares WHERE expires <= now()');
      if(op==='status'){
        const {rows}=await pool.query('SELECT digest,expires FROM cs_cro_shares WHERE site=$1 AND expires > now()',[site]);
        return res.json(rows.length?{digest:rows[0].digest,expires:rows[0].expires}:{});
      }
      if(op==='revoke'){
        await pool.query('DELETE FROM cs_cro_shares WHERE site=$1 AND digest=$2',[site,id]);
        return res.json({});
      }
      const token=crypto.randomBytes(32).toString('hex');
      const payload=seal(token,text);
      const {rows}=await pool.query(`INSERT INTO cs_cro_shares(site,digest,payload,expires)
        VALUES ($1,$2,$3,now()+interval '24 hours')
        ON CONFLICT(site) DO UPDATE SET digest=excluded.digest,payload=excluded.payload,expires=excluded.expires RETURNING expires`,
        [site,digest(token),payload]);
      return res.json({path:'/cro-share/'+token,digest:digest(token),expires:rows[0].expires});
    }catch{return res.sendStatus(503)}
  });
  app.get('/cro-share/:token',headers,async(req,res)=>{
    const {token}=req.params;
    if(!validId(token))return res.sendStatus(404);
    try{
      const {rows}=await pool.query('SELECT payload FROM cs_cro_shares WHERE digest=$1 AND expires > now()',[digest(token)]);
      if(!rows.length)return res.sendStatus(404);
      res.type('text/plain').send(open(token,rows[0].payload));
    }catch{return res.sendStatus(404)}
  });
}
module.exports={register};
