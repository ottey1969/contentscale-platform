'use strict';
// Insert optional callbacks only in the deployment copy of the three homepages.
function instrument(html) {
  for (const path of ['/api/scan/paste', '/api/scan']) {
    const marker = "await fetch('" + path + "',";
    const start = html.indexOf(marker);
    if (start < 0 || start !== html.lastIndexOf(marker)) throw Error('Unexpected scan request count');
    const line = html.lastIndexOf('\n', start) + 1;
    const indent = html.slice(line, start).match(/^\s*/)[0];
    const before = 'const onHomeResult = window.csHomeScanRequest?.();';
    const render = 'displayScanResult(data);';
    const end = html.indexOf(render, start);
    if (end < start || end - start > 2000 || !html.slice(start,end).includes('!data.success) throw'))
      throw Error('Unexpected scan result handler');
    if (html.slice(0,line).trimEnd().endsWith(before)) continue;
    html = html.slice(0,line) + indent + before + '\n' + html.slice(line,end+render.length)
      + '\n' + indent + 'onHomeResult?.();' + html.slice(end+render.length);
  }
  return html;
}
module.exports = {instrument};
