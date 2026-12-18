import {useState} from 'react';
import {authClient} from '../../../lib/auth/client.js';
import {Primary} from '../ui/Primary.jsx';
export function Auth({onAuth,notify}){
  const[notice,setNotice]=useState('');
  const[mode,setMode]=useState('login');
  const[values,setValues]=useState({name:'',email:'',password:''});
  const[otp,setOtp]=useState('');
  const[busy,setBusy]=useState(false);
  const email=values.email.trim().toLowerCase();

  async function submit(e){
    e.preventDefault();
    setBusy(true);
    try{
      if(mode==='login'){
        const result=await authClient.signIn.email({email,password:values.password});
        if(result.error)throw Error(result.error.message);
        await onAuth();
        return;
      }
      if(mode==='register'){
        const result=await authClient.signUp.email({name:values.name.trim(),email,password:values.password});
        if(result.error)throw Error(result.error.message);
        if(result.data?.user?.emailVerified){await onAuth();return;}
        setMode('verify');
        setNotice('A six-digit verification code has been sent to your email. Enter it below to secure your executive access.');
        return;
      }
      if(mode==='verify'){
        const result=await authClient.emailOtp.verifyEmail({email,otp:otp.trim()});
        if(result.error)throw Error(result.error.message);
        const login=await authClient.signIn.email({email,password:values.password});
        if(login.error)throw Error(login.error.message);
        await onAuth();
        return;
      }
      if(mode==='forgot'){
        const result=await authClient.forgetPassword.emailOtp({email});
        if(result.error)throw Error(result.error.message);
        setMode('reset');
        setNotice('A password reset code has been sent if this email belongs to an account.');
        return;
      }
      if(mode==='reset'){
        const result=await authClient.emailOtp.resetPassword({email,otp:otp.trim(),password:values.password});
        if(result.error)throw Error(result.error.message);
        setMode('login');
        setOtp('');
        setValues(v=>({...v,password:''}));
        setNotice('Your password has been reset. You can now sign in.');
      }
    }catch(e){
      setNotice(e.message||'Unable to complete this request.');
      notify(e.message||'Unable to complete this request.');
    }finally{
      setBusy(false);
    }
  }

  async function resendCode(){
    if(!email){setNotice('Enter your email address first.');return;}
    setBusy(true);
    try{
      const result=mode==='reset'
        ?await authClient.forgetPassword.emailOtp({email})
        :await authClient.emailOtp.sendVerificationOtp({email,type:'email-verification'});
      if(result.error)throw Error(result.error.message);
      setNotice('A new code has been sent. Check your inbox.');
    }catch(e){setNotice(e.message||'Unable to send a new code.');}
    finally{setBusy(false);}
  }

  const heading={login:'Welcome back, Chairman.',register:'Your empire begins here.',verify:'Verify your executive access.',forgot:'Recover your access.',reset:'Choose a new password.'}[mode];
  const button={login:'Enter your office',register:'Create executive account',verify:'Verify email and continue',forgot:'Send reset code',reset:'Reset password'}[mode];

  return <div className="access"><div className="access-card">
    <div className="brand-seal">CO</div>
    <div className="access-pretitle">PRIVATE EXECUTIVE ACCESS</div>
    <h1>{heading}</h1>
    <p>Step inside a world of decisions, relationships, influence and extraordinary responsibility.</p>
    {notice&&<p role="status" className="auth-notice">{notice}</p>}
    <form onSubmit={submit} aria-busy={busy}>
      {mode==='register'&&<label>Full name<input required autoComplete="name" placeholder="How should we address you?" value={values.name} onChange={e=>setValues({...values,name:e.target.value})}/></label>}
      <label>Executive email<input type="email" required autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" disabled={mode==='verify'||mode==='reset'} value={values.email} onChange={e=>setValues({...values,email:e.target.value})}/></label>
      {['login','register','reset','verify'].includes(mode)&&<label>{mode==='reset'?'New password':'Password'}<input type="password" required autoComplete={mode==='register'||mode==='reset'?'new-password':'current-password'} minLength={10} placeholder="Minimum 10 characters" value={values.password} onChange={e=>setValues({...values,password:e.target.value})}/></label>}
      {(mode==='verify'||mode==='reset')&&<label>Six-digit email code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}/></label>}
      <Primary type="submit" disabled={busy}>{busy?'Please wait…':button}</Primary>
    </form>
    {mode==='login'&&<><button className="switch-auth" onClick={()=>{setMode('register');setNotice('')}}>New to the office? Establish your account</button><button className="switch-auth" onClick={()=>{setMode('forgot');setNotice('')}}>Forgot password?</button></>}
    {mode==='register'&&<button className="switch-auth" onClick={()=>{setMode('login');setNotice('')}}>Already have an account? Sign in</button>}
    {(mode==='verify'||mode==='reset')&&<><button type="button" className="switch-auth" disabled={busy} onClick={resendCode}>Resend code</button><button type="button" className="switch-auth" onClick={()=>{setMode('login');setOtp('');setNotice('')}}>Return to sign in</button></>}
    {mode==='forgot'&&<button type="button" className="switch-auth" onClick={()=>{setMode('login');setNotice('')}}>Return to sign in</button>}
    <small>All people, institutions and financial events in this experience are fictional.</small>
  </div></div>;
}
