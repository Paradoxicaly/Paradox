export type State = 'Needs you'|'Working'|'Finished'|'Failed'|'Interrupted'|'Outcome unknown'|'Unreachable'
export type Session = {id:number; title:string; provider:string; state:State; project:string; time:string}
const names = [
  'Free expired seats','Midnight crossings','Fare table','Frost alerts','Passenger manifests','Refund window',
  'Daily boarding totals','Offline scanner sync','Season ticket lookup','Boarding pass typography',
  'Round trips with a different vehicle on the return crossing','Port schedule cache','Duplicate bookings',
  'Ticket printer margins','Capacity warnings','Lost ticket lookup','Harbor map labels','Group discounts',
  'Seed packet photos','Planting calendar','Garden bed spacing','Export watering history','Mulch reminder','First bloom'
]
export const projects = ['Ferrywell','Potting Shed','Lighthouse Logbook Import and Archive Tools']
export function sessions(count:number):Session[]{
  return Array.from({length:count},(_,id)=>({
    id, title:id<names.length?names[id]:names[id%names.length]+' · '+Math.floor(id/names.length),
    provider:id%2?'Claude Code':'Codex',
    state:({1:'Needs you',2:'Working',6:'Failed',10:'Interrupted',12:'Outcome unknown',23:'Unreachable'} as Record<number,State>)[id] || 'Finished',
    project:projects[id===3||id>=18&&id<24||id>24&&id%3===0?1:0],
    time:['2m','5m','8m','12m','1h','3h','4h'][id]??(id===23?'3w':id<15?'1d':'3d')
  }))
}
