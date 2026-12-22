// Never hold the first frame for a minimum animation duration.
let scene=Math.floor(Math.random()*3);
try{
 const key='welcomeScene',last=localStorage.getItem(key);
 if(last!==null)scene=(Number(last)+1)%3;
 localStorage.setItem(key,String(scene))
}catch{}
document.documentElement.dataset.welcome=String(scene);
