const normalized=value=>String(value||'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
export function savedAddressSuggestions(data,query){
 const tokens=normalized(query).split(' ').filter(Boolean);if(normalized(query).length<2)return [];
 const seen=new Set(),found=[];
 for(const item of [...(data?.cases||[])].reverse())for(const address of [item.address,...(item.attempts||[]).map(attempt=>attempt.address)]){
  const value=String(address||'').trim(),key=normalized(value);if(!value||seen.has(key)||!tokens.every(token=>key.includes(token)))continue;
  seen.add(key);found.push({value,source:'Saved address',rank:key.startsWith(normalized(query))?0:1});
 }
 return found.sort((a,b)=>a.rank-b.rank).slice(0,5).map(({rank,...item})=>item);
}
export function installAddressSuggestions({getData,lookup,delay=650}){
 let active=null,panel=null,timer=null,version=0,items=[],selected=-1,skip=false;
 function reset(){clearTimeout(timer);version++;panel?.remove();if(active){active.removeAttribute('aria-expanded');active.removeAttribute('aria-controls');active.removeAttribute('aria-activedescendant');}panel=null;active=null;items=[];selected=-1;}
 const eligible=input=>input instanceof HTMLInputElement&&/^(?:address|attemptAddress|\d+-address)$/.test(input.name)&&getData();
 function choose(index){const item=items[index],input=active;if(!item||!input)return;reset();input.value=item.value;skip=true;input.dispatchEvent(new Event('input',{bubbles:true}));skip=false;input.dispatchEvent(new Event('change',{bubbles:true}));input.focus();}
 function render(input,values,status=''){
  if(active!==input||!input.isConnected||!getData())return;
  panel?.remove();items=values;selected=-1;panel=document.createElement('div');panel.className='address-suggestions';panel.id='address-suggestions';panel.setAttribute('role','listbox');panel.setAttribute('aria-label','Address suggestions');
  for(const [index,item]of values.entries()){const button=document.createElement('button');button.type='button';button.id='address-option-'+index;button.setAttribute('role','option');button.setAttribute('aria-selected','false');button.textContent=item.value+' · '+item.source;button.addEventListener('mousedown',event=>event.preventDefault());button.addEventListener('click',()=>choose(index));panel.append(button);}
  const hint=document.createElement('small');hint.textContent=status||(lookup?'Saved addresses work offline. Online suggestions use your device’s address provider.':'Suggestions from saved case and attempt addresses.');panel.append(hint);input.insertAdjacentElement('afterend',panel);input.setAttribute('aria-controls',panel.id);input.setAttribute('aria-expanded',String(values.length>0));
 }
 function suggest(input){
  clearTimeout(timer);if(active!==input)reset();active=input;const ticket=++version,query=input.value.trim(),snapshot=getData();
  const local=savedAddressSuggestions(snapshot,query);render(input,local);
  if(!lookup||query.length<5||query.length>200)return;
  timer=setTimeout(async()=>{
   try{const result=await lookup(query);if(ticket!==version||input.value.trim()!==query||!input.isConnected||getData()!==snapshot)return;
    const values=[...local],keys=new Set(local.map(item=>normalized(item.value)));
    for(const value of result.suggestions||[])if(typeof value==='string'&&value.length<=400&&!keys.has(normalized(value))){values.push({value,source:'Online address'});keys.add(normalized(value));}
    render(input,values.slice(0,7),result.status==='unavailable'?'Online lookup unavailable. Saved suggestions and manual entry still work.':!values.length?'No matches yet. Add more of the street, city, or state.':'');
   }catch{if(ticket===version)render(input,local,'Online lookup unavailable. Saved suggestions and manual entry still work.');}
  },delay);
 }
 document.addEventListener('input',event=>{if(!skip&&eligible(event.target))suggest(event.target);});
 document.addEventListener('focusin',event=>{
  if(eligible(event.target)&&event.target!==active)suggest(event.target);
  else if(active&&!panel?.contains(event.target)&&event.target!==active){
   // Keep the layout stable between pointer-down and click on Save/Cancel.
   if(event.target instanceof HTMLButtonElement){clearTimeout(timer);version++;}else reset();
  }
 });
 document.addEventListener('keydown',event=>{
  if(event.target!==active)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();reset();return;}
  if(['ArrowDown','ArrowUp'].includes(event.key)&&items.length){event.preventDefault();selected=(selected+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;panel.querySelectorAll('[role="option"]').forEach((node,index)=>node.setAttribute('aria-selected',String(index===selected)));active.setAttribute('aria-activedescendant','address-option-'+selected);}
  if(event.key==='Enter'&&selected>=0){event.preventDefault();choose(selected);}
 });
 document.addEventListener('click',event=>{if(active&&event.target!==active&&!panel?.contains(event.target))reset();});
 return {reset};
}
