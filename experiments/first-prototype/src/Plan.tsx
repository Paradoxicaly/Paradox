import {useState} from 'react'
import {ArrowUpRight, Check, ChevronRight, Circle, FileText, ListChecks, Play, RotateCw, SquarePen} from 'lucide-react'
import './plan.css'
const fixtures = [
  {title:'Seat holds',brief:'A held seat frees itself after ten minutes. Nobody can pay for a seat after the hold has expired, even if two tabs are open.',tasks:['Expire holds on the server','Show the remaining time','Handle two tabs paying at once','Document the rule for operators'],criteria:['A hold ends after ten minutes','Payment after expiry is refused','Two tabs cannot both pay'],tests:['Release a seat at ten minutes','Submit payment after expiry','Confirm payment from two tabs']},
  {title:'Winter timetable',brief:'Offer a reduced winter service without hiding standard sailings from operators.',tasks:['Import winter crossing times','Preview the timetable','Publish a passenger notice'],criteria:['Every island has a return trip','Holiday overrides win'],tests:['Check every port pair','Compare December 25 with the weekly schedule']}
]
export const planTitles=fixtures.map(f=>f.title)
type Props={id:number;openSession:(id:number)=>void;openNote:()=>void}
type Focus={kind:'task'|'criterion';index:number}
const snapshots=fixtures.map((plan,i)=>({brief:plan.brief,done:plan.tasks.map((_,j)=>!i&&j<2),passed:plan.criteria.map((_,j)=>!i&&!j),draft:!!i}))
export function Plan({id,openSession,openNote}:Props){
  const plan=fixtures[id]
  const [data,refresh]=useState(snapshots[id])
  function update(next:Partial<typeof data>){snapshots[id]={...snapshots[id],...next};refresh(snapshots[id])}
  const [focus,select]=useState<Focus>({kind:'criterion',index:id?0:1})
  const [editing,edit]=useState(false)
  const [running,run]=useState(false)
  const [opinion,ask]=useState(false)
  const test=focus.kind==='criterion', idx=focus.index
  const missing=data.passed.filter(x=>!x).length
  const stale=!id&&idx===1&&!data.passed[idx]
  const done=data.done.filter(Boolean).length
  function check(){
    if(running)return
    run(true)
    window.setTimeout(()=>{update({passed:snapshots[id].passed.map((v,i)=>i===idx||v)});run(false)},650)
  }
  return <div className="pd-plan">
    <section>
      <header className="pd-top"><ListChecks size={16}/><strong>{plan.title}</strong><span className="pd-spacer"/><span className="pd-secondary">{data.draft?'Draft':done+' of '+plan.tasks.length+' tasks'}</span></header>
      <div className="pp-paper">
        <div className="pp-pre">Ferrywell <ChevronRight size={12}/> Plan {id?'02':'01'}<button aria-label="Edit goal" title="Edit goal" onClick={()=>edit(!editing)}><SquarePen size={15}/></button></div>
        <h1>{plan.title}</h1>
        {editing?<><textarea autoFocus value={data.brief} onChange={e=>update({brief:e.target.value,passed:data.passed.map(()=>false)})}/><button className="pp-action" onClick={()=>edit(false)}>Done editing</button></>:<p>{data.brief}</p>}
        <h2>Tasks</h2>
        {plan.tasks.map((label,i)=><div key={i} className="pp-row" data-active={!test&&i===idx}>
          <button className="pp-mark" aria-label={(data.done[i]?'Reopen ':'Mark done ')+label} onClick={()=>update({done:data.done.map((v,j)=>i===j?!v:v)})}>{data.done[i]?<Check size={16}/>:<Circle size={14}/>}</button>
          <button className="pp-body" onClick={()=>select({kind:'task',index:i})}>{label}<span>{i%2?'Claude Code':'Codex'}</span></button></div>)}
        <h2>Done when</h2>
        {plan.criteria.map((label,i)=><button key={i} className="pp-row pp-test" data-active={test&&i===idx} onClick={()=>{select({kind:'criterion',index:i});ask(false)}}>
          <i className={'pd-proof '+(data.passed[i]?'passed':!id&&i===1?'stale':'empty')}/>{label}<span className="pd-spacer"/><ChevronRight size={14}/></button>)}
        {data.draft&&<button className="pp-action" onClick={()=>update({draft:false})}>Move to in progress</button>}
      </div>
    </section>
    <aside>
      <header className="pd-top"><strong>{test?'Criterion':'Task'} {idx+1}</strong><span className="pd-spacer"/><span className="pd-secondary">Ferrywell</span></header>
      <div className="pp-info">
        <h2>{(test?plan.criteria:plan.tasks)[idx]}</h2>
        {test?<><div className="pp-verdict"><i className={'pd-proof '+(data.passed[idx]?'passed':'stale')}/>{data.passed[idx]?'Passed on this version':stale?'Evidence is out of date':'No evidence yet'}</div>
        <p>{data.passed[idx]?'The example check matches the current revision.':stale?'The check passed at 14:02. Task 2 changed checkout.ts at 14:08. Run the check again to verify this version.':'Run a check to verify this criterion against the selected version.'}</p>
        <h3>Checks</h3><button disabled={running} className="pp-link" onClick={check}>{plan.tests[idx]}<span>{running?'Running…':data.passed[idx]?'Run again':'Run'} <Play size={12}/></span></button>
        <button className="pp-link" onClick={()=>ask(!opinion)}>Second opinion<span>{opinion?'Hide':'Ask Codex'} <ArrowUpRight size={13}/></span></button>
        {opinion&&<p>Simulated opinion · {data.passed[idx]?'The fixture passes. I’d also test an interrupted request.':'I can’t verify this yet. Check the current version before accepting.'}</p>}</>:<>
        <p>{data.done[idx]?'Marked done. Review the session and check the criteria before integrating.':'Work through this task in the same Ferrywell worktree as the previous task.'}</p>
        <button className="pp-link" onClick={()=>openSession(idx%2)}>View example session<span>{idx%2?'Claude Code':'Codex'} <ArrowUpRight size={14}/></span></button>
        <button className="pp-link" onClick={()=>update({done:data.done.map((v,j)=>idx===j?!v:v)})}>{data.done[idx]?'Reopen task':'Mark done'}<Check size={14}/></button></>}
        <h3>Linked work</h3>
        <button className="pp-link" onClick={openNote}><FileText size={15}/>{id?'Winter timetable':'Seat holds'}<span>Note <ArrowUpRight size={13}/></span></button>
        <button className="pp-link" onClick={()=>openSession(id||0)}>{id?'Midnight crossings':'Free expired seats'}<span>Session <ArrowUpRight size={13}/></span></button>
      </div>
    </aside>
    <footer className="pd-proofFoot"><i className={'pd-proof '+(missing?'stale':'passed')}/>{missing?missing+' of '+data.passed.length+' criteria need evidence.':'All example checks passed.'}<span className="pd-spacer"/>{missing>0&&<button onClick={()=>select({kind:'criterion',index:data.passed.indexOf(false)})}><RotateCw size={12}/> Review next</button>}</footer>
  </div>
}
