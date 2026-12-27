// The operation UUID is generated once and survives retries and offline replay.
const numbers=[322,314,520,701,71,999,279];
function draw(seed){
 let value=0;
 for(const ch of String(seed))value=(Math.imul(value,31)+ch.charCodeAt(0))>>>0;
 return numbers[value%numbers.length]
}
export function applyLike(place,who,action){
 const likes=new Set(place.likes);
 const before=likes.size;
 if(action.checked)likes.add(who);else likes.delete(who);
 place.likes=[...likes];
 if(likes.size<2)delete place.loveNumber;
 else if(before<2)place.loveNumber=draw(action.operationId)
}
export function likeLabel(place){
 if(place.likes?.length!==2)return place.likes?.length||'赞';
 // Records from before this feature have no stored draw.
 return numbers.includes(place.loveNumber)?place.loveNumber:draw(place.id)
}
