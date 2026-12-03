(function(){
 const visible=node=>{const style=getComputedStyle(node);return style.display!=='none'&&style.visibility!=='hidden'&&node.getClientRects().length>0;};
 if(/^\/(?:login|sign[-_]?in)(?:\/|$)/i.test(location.pathname)||[...document.querySelectorAll('input[type="password"],input[autocomplete="one-time-code"]')].some(visible))return {error:'Finish signing in, then open one assigned job.'};
 const root=document.querySelector('main,[role="main"]')||document.body;
 if(!root)return {error:'This page has not loaded yet.'};
 const lines=[];let length=0;
 function walk(node){
  if(node.nodeType===Node.TEXT_NODE){const value=node.textContent.trim();if(value){lines.push(value);length+=value.length+1;}return;}
  if(node.nodeType!==Node.ELEMENT_NODE||!visible(node)||node.matches('script,style,noscript,input,textarea,select,button,nav,header,footer,[contenteditable],[aria-hidden="true"]'))return;
  for(const child of node.childNodes){walk(child);if(length>80000)break;}
 }
 walk(root);
 if(length>80000)return {error:'Open one job’s detail page before importing. This page contains too much text.'};
 if(!lines.length)return {error:'No readable job details found. Use paste or share the job PDF into MTCS.'};
 return {text:lines.join('\n')};
})()
