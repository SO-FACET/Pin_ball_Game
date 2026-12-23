export const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
// The brand span keeps the exact copy while the shared stylesheet displays the navbar SVG.
export const brandCopy=value=>escape(value).replace(/(?<![\w@/.-])SO\s*\/\s*FACET(?![\w@/]|\.[A-Za-z0-9])/g,name=>'<span class="facet-inline-logo">'+name+'</span>');
export const jsonLD=value=>JSON.stringify(value).replaceAll('<','\\u003c');
export const origin='https://sofacet.com';
export const link=(path,label)=>`<a href="${escape(path)}">${brandCopy(label)}</a>`;
