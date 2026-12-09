import {escape as e} from './search-html.mjs';
import {content} from './search-pages.mjs';
export function merchantFeed(products,{env=process.env}={}){
 // Do not advertise a preview, an enquiry-only piece, or an unconfirmed purchasing flow.
 if(env.MERCHANT_FEEDS_ENABLED!=='true'||env.COMMERCE_CHECKOUT_CONFIRMED!=='true')throw Error('merchant_setup_required');
 if(!['returns','shipping'].every(k=>content.pages[k].approved))throw Error('merchant_policies_required');
 const tag=(name,value)=>value==null?'':`<g:${name}>${e(value)}</g:${name}>`;
 const items=[];
 for(const p of products){if(p.enquiry||!p.images.length||!p.description)continue;
  for(const v of p.variants){
   if(v.price==null||!v.sku)continue;
   // Backorder/preorder requires an actual availability date; never invent one.
   if(v.madeToOrder)continue;
   const colour=v.options.find(o=>/metal|colou?r/i.test(o.name))?.value;
   const size=v.options.find(o=>/size/i.test(o.name))?.value;
   const url='https://sofacet.com/products/'+p.slug+'?variant='+encodeURIComponent(v.id);
   items.push('<item>'+tag('id',v.id)+tag('item_group_id',p.id)+tag('title',p.name+' — '+v.title)+tag('description',p.description)+tag('link',url)+tag('image_link',p.images[0])+p.images.slice(1,11).map(x=>tag('additional_image_link',x)).join('')+tag('price',v.price.toFixed(2)+' INR')+tag('availability',v.available?'in_stock':'out_of_stock')+tag('condition','new')+tag('brand','SO/ FACET')+tag('color',colour)+tag('size',size)+'</item>');
  }
 }
 return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>SO/ FACET</title><link>https://sofacet.com/</link><description>SO/ FACET jewellery</description>${items.join('')}</channel></rss>`;
}
