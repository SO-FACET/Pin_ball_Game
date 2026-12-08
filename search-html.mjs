export const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const jsonLD=value=>JSON.stringify(value).replaceAll('<','\\u003c');
export const origin='https://sofacet.com';
export const link=(path,label)=>`<a href="${escape(path)}">${escape(label)}</a>`;
