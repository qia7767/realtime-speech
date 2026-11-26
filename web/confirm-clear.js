const confirmDialog=document.querySelector('#confirm-clear-dialog');
const confirmTitle=document.querySelector('#confirm-clear-title'),confirmMessage=document.querySelector('#confirm-clear-message');
let confirmPending=null;
window.confirmClear=(title,message)=>{if(confirmPending)return Promise.resolve(false);confirmTitle.textContent=title;confirmMessage.textContent=message;confirmDialog.returnValue='';return new Promise(resolve=>{confirmPending=resolve;try{confirmDialog.showModal()}catch(e){confirmPending=null;resolve(false)}})};
confirmDialog.addEventListener('close',()=>{if(confirmPending){const resolve=confirmPending;confirmPending=null;resolve(confirmDialog.returnValue==='confirm')}});
