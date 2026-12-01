const $=id=>document.getElementById(id);let setup=false;
try{
 const response=await fetch('/api/pc/session',{cache:'no-store'});if(!response.ok)throw new Error('This address is not configured for MTCS.');const state=await response.json();
 if(state.authenticated){location.replace('/');}
 else if(!state.configured&&!state.local){$('message').textContent='Finish initial setup on your Windows PC, then return here.';}
 else{
  setup=!state.configured;$('title').textContent=setup?'Set up your PC login':'Sign in to your PC';$('intro').textContent=setup?'Choose a password for accessing MTCS from this PC and your phone.':'Open your private process-service workspace.';
  $('message').textContent=setup?'Use at least 12 characters. Your existing vault keeps its own passphrase.':'Enter the PC login password you created on your Windows PC.';
  $('password').minLength=setup?12:1;$('password').autocomplete=setup?'new-password':'current-password';$('confirm-wrap').hidden=!setup;$('confirm').required=setup;$('submit').textContent=setup?'Create PC login':'Sign in';$('login').hidden=false;
 }
}catch(error){$('message').textContent=error.message;}
$('login').addEventListener('submit',async event=>{
 event.preventDefault();if(setup&&$('password').value!==$('confirm').value){$('message').textContent='The passwords do not match.';return;}$('submit').disabled=true;
 try{const response=await fetch('/api/pc/'+(setup?'setup':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value})});const result=await response.json();if(!response.ok)throw new Error(result.error||'Sign-in failed.');$('password').value='';$('confirm').value='';location.replace('/');}
 catch(error){$('message').textContent=error.message;$('submit').disabled=false;}
});
