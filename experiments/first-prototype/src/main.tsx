import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {createRoot} from 'react-dom/client'
import {Dialog} from '@base-ui/react/dialog'
import {ArrowUpRight,BookOpen,ChevronDown,ChevronRight,CircleAlert,CircleDashed,CircleHelp,CircleX,Columns2,FileText,Folder,FolderLock,Grid2X2,Inbox,ListChecks,Maximize2,MessageSquare,Moon,PanelLeft,PanelRight,Plus,RotateCw,Search,SlidersHorizontal,SquareTerminal,Sun,Terminal,Waves,X} from 'lucide-react'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/literata'
import './shell.css'
import {sessions,projects,type State,type Session} from './fixtures'
import {Plan,planTitles} from './Plan'
import {Conversation} from './Conversation'
import {Knowledge,notes} from './Knowledge'
import {Review} from './Review'

const desktopMac=navigator.userAgent.includes('Electron')&&navigator.userAgent.includes('Macintosh')
const faces=['Source Serif 4','Newsreader','Literata','System']
const spaces=['Workspace','Intelligence','Knowledge']
const icons=[Columns2,ListChecks,BookOpen]
const demoNames=['Codex & changes','Claude Code & changes','Four sessions','Plan & criteria','Note & linked work']
type View='pair'|'grid'|'plan'|'note'
type Modal='Inbox'|'Search'|'Study'|'Trust'|'New session'|null
const all=sessions(200)
function Preference<T>(key:string,fallback:T):[T,(v:T)=>void]{
  const [value,set]=useState<T>(()=>{try{return JSON.parse(localStorage.getItem(key)??'null')??fallback}catch{return fallback}})
  return [value,v=>{set(v);localStorage.setItem(key,JSON.stringify(v))}]
}
function Status({value}:{value:State}){
  const mark=value==='Needs you'?<CircleAlert size={14}/>:value==='Failed'?<CircleX size={14}/>:value==='Outcome unknown'?<CircleHelp size={14}/>:value==='Interrupted'?<CircleDashed size={14}/>:<i/>
  return <span className="pd-state" data-state={value} title={value} role="img" aria-label={value}>{mark}</span>
}
function useWidth(){
  const [w,set]=useState(innerWidth)
  useEffect(()=>{const resize=()=>set(innerWidth);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
  return w
}
function App(){
  const [layout,setLayout]=Preference('layout','instrument')
  const [theme,setTheme]=Preference('theme',matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')
  const [face,setFace]=Preference('face',0)
  const [ratio,resize]=Preference('split',54)
  const [view,setView]=useState<View>('pair')
  const [space,setSpace]=useState(0)
  const [id,choose]=useState(0)
  const [plan,setPlan]=useState(0)
  const [note,setNote]=useState(0)
  const [expanded,expand]=useState<string[]>([])
  const [collapsed,collapse]=useState<string[]>([])
  const [count,setCount]=useState(24)
  const [created,create]=useState<Session[]>([])
  const [resolved,resolve]=useState<number[]>([])
  const [modal,show]=useState<Modal>(null)
  const [query,filter]=useState('')
  const [highlight,highlightRow]=useState(0)
  const [provider,setProvider]=useState('Codex')
  const [feedback,send]=useState<{id:number;text:string;serial:number}>()
  const [hidden,hide]=useState(false)
  const [overlay,setOverlay]=useState(false)
  const [side,setSide]=useState(false)
  const [full,maximize]=useState(false)
  const [running,run]=useState(false)
  const [counter,tick]=useState(0)
  const [proof,report]=useState({state:'passed',detail:''})
  const width=useWidth()
  const drawer=width<1100
  const rail=drawer?overlay:!hidden
  const pane=useRef<HTMLDivElement>(null)
  const list=[...created,...all.slice(0,count)].map(s=>resolved.includes(s.id)?{...s,state:'Finished' as const}:s)
  const selected=list.find(s=>s.id===id)??all[id]
  const needed=list.filter(s=>s.state==='Needs you'||s.state==='Failed')
  const narrow=width-(rail&&!drawer?240:0)<(selected.provider==='Codex'?790:925)
  const page=view==='pair'?(id===1?1:0):view==='grid'?2:view==='plan'?3:4
  const settings=layout==='console'
  const toggleLayout=()=>setLayout(settings?'instrument':'console')
  const toggleTheme=()=>setTheme(theme==='dark'?'light':'dark')
  function dialog(m:Modal){show(m);filter('');highlightRow(0);setOverlay(false)}
  function open(v:View,i=0){
    setView(v);setSide(false);maximize(false);setOverlay(false);show(null);run(false)
    setSpace(v==='plan'?1:v==='note'?2:0)
    if(v==='pair'){choose(i);if(i!==id)send(undefined)}
    if(v==='note')setNote(i)
    if(v==='plan')setPlan(i)
  }
  function go(n:number){open((['pair','pair','grid','plan','note'] as View[])[n],n===1?1:0)}
  function review(i:number){if(view==='grid')open('pair',i); if(narrow)setSide(true);else{maximize(false);resize(43)}}
  const toggleRail=()=>drawer?setOverlay(!overlay):hide(!hidden)
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!modal){setOverlay(false);if(full)maximize(false)}
      if(!(e.metaKey||e.ctrlKey)||e.altKey)return
      const k=e.key.toLowerCase()
      if(k==='k'){e.preventDefault();dialog('Search')}
      else if(modal)return
      else if(k==='\\'){e.preventDefault();toggleLayout()}
      else if(k==='b'&&!(e.target as HTMLElement).closest('input, textarea, [contenteditable=true]')){e.preventDefault();toggleRail()}
      else if(/^[1-5]$/.test(k)){e.preventDefault();go(+k-1)}
      else if(e.shiftKey&&k==='l'){e.preventDefault();toggleTheme()}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  })
  useEffect(()=>{
    document.documentElement.dataset.theme=theme
    document.documentElement.dataset.layout=layout
    document.documentElement.style.setProperty('--serif',face===3?'var(--sans)':'"'+faces[face]+' Variable", Georgia, serif')
  },[theme,layout,face])
  const commands=[
    ...demoNames.map((label,i)=>({label,kind:'⌘'+(i+1),action:()=>go(i)})),
    {label:'Switch design direction',kind:'⌘\\',action:toggleLayout},
    {label:'Toggle light and dark',kind:'⇧⌘L',action:toggleTheme},
    {label:'Prototype settings',kind:'Study',action:()=>dialog('Study')},
    ...list.map(s=>({label:s.title,kind:s.project+' · '+s.provider,action:()=>open('pair',s.id)})),
    ...notes.map((label,i)=>({label,kind:'Knowledge',action:()=>open('note',i)}))
  ].filter(a=>(a.label+' '+a.kind).toLowerCase().includes(query.toLowerCase())).slice(0,60)
  function group(title:string,items:{label:string;id:number;session?:Session}[],limit=6){
    const folded=collapsed.includes(title), more=expanded.includes(title)
    return <div className="pd-group" key={title}><button className="pd-groupName" aria-expanded={!folded} onClick={()=>collapse(folded?collapsed.filter(t=>t!==title):[...collapsed,title])}>{folded?<ChevronRight/>:<ChevronDown/>}<Folder/>{title}</button>
      {!folded&&items.slice(0,more?items.length:limit).map(({label,id:i,session:s})=><button key={i} className="pd-row" data-active={space===0?view==='pair'&&id===i:space===1?view==='plan'&&plan===i:view==='note'&&note===i} title={label+(s?' · '+s.provider+' · '+s.state:'')} onClick={()=>open(space===0?'pair':space===1?'plan':'note',i)}>
        {s?<Status value={s.state}/>:space===2?<FileText size={14}/>:<ListChecks size={14}/>}<span className="pd-truncate">{label}</span>{s&&<small>{s.time}</small>}</button>)}
      {!folded&&items.length>limit&&<button className="pd-more" onClick={()=>expand(more?expanded.filter(t=>t!==title):[...expanded,title])}>{more?'Show less':'Show '+(items.length-limit)+' more'}</button>}</div>
  }
  const frame=(s:Session,compact=false)=><section className="pd-conversation" key={s.id}>
    <header className="pd-top">
      <button className="pd-title" title={s.project+' / '+s.title+' · '+s.state} onClick={()=>compact?open('pair',s.id):dialog('Search')}>
        {compact&&<Status value={s.state}/>}<span className="pd-truncate">{!compact&&<span className="pd-path">{s.project} <ChevronRight size={12}/> </span>}<strong>{s.title}</strong></span>
      </button>
      <span className="pd-spacer"/>
      <span className="pd-provider" title={s.provider+' · '+s.state+' · Simulated'}>{s.provider==='Codex'?<SquareTerminal size={15}/>:<Terminal size={15}/>}{s.provider}</span>
      {compact?<button className="pd-icon" aria-label={'Expand '+s.title} onClick={()=>open('pair',s.id)}><Maximize2/></button>:<>
        <button className="pd-icon" title="Four sessions  ⌘3" aria-label="Four sessions" onClick={()=>go(2)}><Grid2X2/></button>
        <button className="pd-icon" title="Toggle changes" aria-label="Toggle changes" onClick={()=>narrow?setSide(true):maximize(!full)}><PanelRight/></button>
      </>}
    </header>
    <div className="pd-content"><Conversation id={s.id} title={s.title} provider={s.provider} compact={compact} feedback={feedback?.id===s.id?feedback:undefined} onResolve={()=>resolve(prev=>[...prev,s.id])} onChanges={()=>review(s.id)}/></div>
  </section>
  const split=(v:number)=>resize(Math.min(68,Math.max(35,v)))
  return <div className="pd-app" data-mac={desktopMac} data-rail={rail} data-drawer={drawer}>
    {drawer&&rail&&<button className="pd-scrim" aria-label="Dismiss sidebar" onClick={toggleRail}/>}
    {rail&&<aside className="pd-rail">
      <div className="pd-brand">{!desktopMac&&<><Waves size={18}/><strong>Paradox</strong></>}<span className="pd-spacer"/><button className="pd-icon" aria-label="Hide sidebar" onClick={toggleRail}><PanelLeft/></button></div>
      <div className="pd-tools">
        <button className="pd-nav pd-search" onClick={()=>dialog('Search')}><Search/>Search or run…<kbd>⌘K</kbd></button>
        <button className="pd-nav" onClick={()=>dialog('Inbox')}><Inbox/>Inbox{needed.length>0&&<b>{needed.length}</b>}</button>
        <div className="pd-navspace">{spaces.map((name,i)=>{const Icon=icons[i];return <button key={i} className="pd-nav" aria-pressed={space===i} onClick={()=>setSpace(i)}><Icon/>{name}</button>})}</div>
      </div>
      <div className="pd-scroll" key={space}>
        {space===0?<>{projects.slice(0,2).map((name,i)=>group(name,list.filter(s=>s.project===name).map(s=>({label:s.title,id:s.id,session:s})),i?4:7))}
          <button className="pd-groupName" title={projects[2]} onClick={()=>dialog('Trust')}><ChevronRight/><FolderLock/><span className="pd-truncate">{projects[2]}</span></button></>:
          space===1?planTitles.map((label,i)=>group(i?'Drafts':'In progress',[{id:i,label}])):['Ferrywell','Potting Shed','Reading'].map((name,i)=>group(name,notes.map((label,id)=>({id,label})).filter(n=>i===0?n.id<30:i===1?n.id>=30&&n.id<35:n.id>=35),9))}
      </div>
      {space===0&&<button className="pd-nav pd-new" onClick={()=>dialog('New session')}><Plus/>New session</button>}
      <div className="pd-bottom"><button className="pd-mode" onClick={toggleLayout} title="Switch design  ⌘\"><span>{settings?'B':'A'}</span>{settings?'Console':'Instrument'}</button>
        <span className="pd-spacer"/><button className="pd-icon" title="Toggle theme  ⇧⌘L" aria-label="Toggle theme" onClick={toggleTheme}>{theme==='light'?<Moon/>:<Sun/>}</button>
        <button className="pd-icon" title="Prototype settings" aria-label="Prototype settings" onClick={()=>dialog('Study')}><SlidersHorizontal/></button></div>
    </aside>}
    <main className="pd-main">
      {(!rail||drawer)&&<div className="pd-mini"><button className="pd-icon" onClick={toggleRail} aria-label="Show sidebar"><PanelLeft/></button><button className="pd-icon" onClick={()=>dialog('Search')} aria-label="Search"><Search/></button><button onClick={toggleLayout}>{settings?'Console':'Instrument'}</button><span className="pd-spacer"/>{view==='pair'&&narrow&&<button onClick={()=>setSide(!side)}>{side?'Conversation':'Changes'}</button>}<button className="pd-icon" onClick={toggleTheme} aria-label="Toggle theme">{theme==='light'?<Moon/>:<Sun/>}</button></div>}
      <div className="pd-stage">
        {view==='note'?<Knowledge noteId={note} onOpenSession={i=>open('pair',i)} onSelectNote={i=>open('note',i)}/>:view==='plan'?<Plan id={plan} key={plan} openSession={i=>open('pair',i)} openNote={()=>open('note',plan?3:0)}/>:view==='grid'?<div className="pd-grid">{[0,1,2,3].map(i=>frame(list.find(s=>s.id===i)!,true))}</div>:
          <div className="pd-work">
            <div ref={pane} className="pd-pair" data-single={narrow?(side?'review':'chat'):full?'chat':''} style={{'--ratio':ratio+'%'} as CSSProperties}>
              {frame(selected)}
              <div role="separator" tabIndex={0} aria-label="Resize changes" aria-orientation="vertical" aria-valuenow={Math.round(ratio)} aria-valuemin={35} aria-valuemax={68} className="pd-divider"
                onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}}
                onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const r=pane.current!.getBoundingClientRect();split(100*(e.clientX-r.left)/r.width)}}
                onDoubleClick={()=>resize(54)} onKeyDown={e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();split(ratio+(e.key==='ArrowRight'?2:-2))}}}/>
              <div className="pd-review"><Review id={id} run={counter} onProof={(state,detail)=>{report({state,detail});run(false)}} onSend={text=>{send({text,id,serial:Date.now()});setSide(false)}} onNote={()=>open('note',0)}/></div>
            </div>
            <footer className="pd-proofFoot" title="Simulated check · Example files only"><i className={'pd-proof '+(running?'stale':proof.state)}/><span className="pd-truncate" role="status">{running?'Checking example files…':proof.detail}</span><span className="pd-spacer"/><small>Simulated</small><button disabled={running} onClick={()=>{run(true);tick(counter+1)}}><RotateCw size={12}/>Run again</button></footer>
          </div>}
      </div>
    </main>
    <Dialog.Root open={!!modal} onOpenChange={v=>{if(!v)show(null)}}>
      <Dialog.Portal>
        <Dialog.Backdrop className="pd-backdrop"/>
        <Dialog.Popup className="pd-dialog">
          <div className="pd-modalHead"><Dialog.Title>{modal==='Study'?'Design study':modal==='Trust'?'Untrusted project':modal}</Dialog.Title><Dialog.Close aria-label="Close dialog" className="pd-icon"><X/></Dialog.Close></div>
          {modal==='Search'&&<>
            <input autoFocus aria-label="Find a session, note or command" placeholder="Find a session, note or command…" value={query} onChange={e=>{filter(e.target.value);highlightRow(0)}} onKeyDown={e=>{
              if(e.key==='Enter'&&commands[highlight]){show(null);commands[highlight].action()}
              if(e.key==='ArrowDown'||e.key==='ArrowUp'){
                e.preventDefault()
                const next=Math.max(0,Math.min(commands.length-1,highlight+(e.key==='ArrowDown'?1:-1)))
                highlightRow(next);document.getElementById('option'+next)?.scrollIntoView({block:'nearest'})
              }
            }}/>
            <div className="pd-results">{commands.map((c,i)=><button className="pd-option" key={i} id={'option'+i} data-active={highlight===i} onClick={()=>{show(null);c.action()}}><span className="pd-truncate">{c.label}</span><small>{c.kind}</small></button>)}{!commands.length&&<p>No matching items</p>}</div>
          </>}
          {modal==='Study'&&<>
            <p>Round 1 · Five views, two directions. Everything here uses invented data. Edits last until reload.</p>
            {demoNames.map((label,i)=><button key={i} className="pd-option" data-active={page===i} onClick={()=>go(i)}>{label}<small>⌘{i+1}</small></button>)}
            <div className="pd-settings">
              <label>Direction<select value={layout} onChange={e=>setLayout(e.target.value)}><option value="instrument">A · Instrument</option><option value="console">B · Console</option></select></label>
              <label>Appearance<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">Dark</option><option value="light">Light</option></select></label>
              <label>Notes and plans<select value={face} onChange={e=>setFace(+e.target.value)}>{faces.map((n,i)=><option key={i} value={i}>{n}</option>)}</select></label>
              <label>Example sessions<select value={count} onChange={e=>{setCount(+e.target.value);if(id>=24&&id<200)choose(0)}}><option>24</option><option>200</option></select></label>
            </div>
          </>}
          {modal==='Inbox'&&<><h3>Needs you</h3>{needed.length?needed.map(s=><button className="pd-option" key={s.id} onClick={()=>open('pair',s.id)}><Status value={s.state}/>{s.title}<small>{s.state} · {s.provider}</small></button>):<p>Nothing needs you right now.</p>}<h3>Recent work</h3>{list.filter(s=>s.state==='Finished').slice(0,4).map(s=><button className="pd-option" key={s.id} onClick={()=>open('pair',s.id)}>{s.title}<small>{s.project} · {s.time}</small></button>)}</>}
          {modal==='Trust'&&<><h3>{projects[2]}</h3><p>This example folder is locked. No files, tools or agents will be opened.</p></>}
          {modal==='New session'&&<form onSubmit={e=>{
            e.preventDefault()
            const i=200+created.length
            create([{id:i,title:query.trim()||'Untitled session',provider,project:projects[0],state:'Finished',time:'now'},...created])
            open('pair',i)
          }}><p>Create a local example in Ferrywell. No agent will run.</p>
            <input autoFocus aria-label="Session name" placeholder="Session name" value={query} onChange={e=>filter(e.target.value)}/>
            <div className="pd-settings"><label>Example agent<select value={provider} onChange={e=>setProvider(e.target.value)}><option>Codex</option><option>Claude Code</option></select></label></div>
            <button className="pd-submit" type="submit">Create session <ArrowUpRight size={14}/></button></form>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
