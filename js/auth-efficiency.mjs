// Coalesce concurrent verification only; never cache a successful identity.
const states=new WeakMap();
export function getSessionBoundVerifiedUser(client){
  let state=states.get(client);
  if(!state){
    state={epoch:0,known:false,id:null,pending:null};
    states.set(client,state);
    client.auth.onAuthStateChange((event,session)=>{
      const id=session?.user?.id||null;
      if((state.known&&state.id!==id)||event==='SIGNED_OUT'){
        state.epoch++;state.pending=null;
      }
      state.known=true;state.id=id;
    });
  }
  if(state.pending)return state.pending;
  const epoch=state.epoch;
  const request=Promise.resolve().then(()=>client.auth.getUser()).then(result=>{
    if(epoch!==state.epoch||(state.known&&result.data?.user&&state.id!==result.data.user.id)){
      return {data:{user:null},error:new Error('Authentication changed during verification')};
    }
    return result;
  }).finally(()=>{if(state.pending===request)state.pending=null;});
  state.pending=request;
  return request;
}
// No credential is retained. Only one action in the login page can mutate student auth.
export function createExclusiveLoginAction(){
  let busy=false;
  return action=>async event=>{
    event?.preventDefault?.();
    if(busy)return;
    busy=true;
    try{return await action(event);}finally{busy=false;}
  };
}
// Look up existing session before changing storage preference. A truly empty
// session does not require a network logout. A failed logout is not a safe login.
export async function prepareFreshStudentLogin(sb,{clearStorage,setRemember,remember}){
  const {data,error}=await sb.auth.getSession();
  if(error)throw error;
  if(data?.session){
    const result=await sb.auth.signOut();
    if(result?.error&&result.error.code!=='session_not_found'&&result.error.name!=='AuthSessionMissingError')throw result.error;
  }
  clearStorage();
  setRemember(remember);
}
