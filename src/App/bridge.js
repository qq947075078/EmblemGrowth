'use strict';
function rpc(op,body={}){return new Promise((resolve,reject)=>{let id=++seq;pending[id]={resolve,reject};let msg=JSON.stringify({op,id,...body});if(window.eg)window.eg.post(msg);else location.href='growth://local/'+encodeURIComponent(msg)})}
function receive({id,error,result}){const p=pending[id];if(!p)return;delete pending[id];if(error)p.reject(Error(error));else p.resolve(result)}
