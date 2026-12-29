import { useEffect, useRef, useState } from 'preact/hooks'
import { countData, getTask, triedOut } from '../data'
import { AddProject } from './AddProject'
import { AskPage, type AskFor } from './AskPage'
import type { Selected } from './drawMap'
import { Review } from './Review'
import { Help } from './Help'
import { Home } from './Home'
import { NewTask } from './NewTask'
import { People } from './People'
import { PersonForm } from './PersonForm'
import { Profile } from './Profile'
import { Settings } from './Settings'
import { t } from './strings'
import { draftScreen, loadDraft } from './chatDraft'
import { TaskPage } from './TaskPage'
import { ProjectPage, Together } from './Together'
import { IntroducePage } from './IntroducePage'
import { Tasks } from './Tasks'
import { Projects } from './Projects'

export type Screen = keyof typeof t.screens
export type Counts = Awaited<ReturnType<typeof countData>>

export function App() {
  // After a reload with unfinished work (often an iPhone, back from an AI chat), reopen that screen.
  const [screen, setScreen] = useState<Screen>(() => draftScreen() ?? 'map')
  const [selected, setSelected] = useState<Selected>(null)
  const [person, setPerson] = useState<{ id: number; from: 'map' | 'people' | 'task' | 'review'; edit?: boolean }>({ id: 0, from: 'map' })
  const [askWho, setAskWho] = useState(0) // "Ask Lena" on a profile: the new task goes straight to an ask for her
  const [task, setTask] = useState(() => Number(loadDraft('ask').taskId) || 0) // so Back from a reopened ask finds its task
  const [project, setProject] = useState(0)
  const [projectFrom, setProjectFrom] = useState<'together' | 'projects'>('together')
  const [ask, setAsk] = useState<AskFor>(() => { const d = loadDraft('ask'); return { taskId: Number(d.taskId) || 0, skillId: Number(d.skillId) || 0, personId: Number(d.personId) || 0 } })
  const [mapTask, setMapTask] = useState(0) // a task shown on the map
  const [askFrom, setAskFrom] = useState<'task' | 'map'>('task')
  const [intro, setIntro] = useState<{ id: number; from: 'map' | 'person' }>({ id: 0, from: 'map' })
  const openIntro = (id: number, from: 'map' | 'person') => { setIntro({ id, from }); go('introduce') }
  const [helpFrom, setHelpFrom] = useState<'map' | 'tasks'>('map')
  const [skill, setSkill] = useState('') // set when a person is added from a task that needs this skill
  const [counts, setCounts] = useState<Counts>({ people: 0, projects: 0, skills: 0, empty: true })
  const [message, setMessage] = useState('')
  const [arrived, setArrived] = useState<{ text: string; after: number } | null>(null) // a project was just saved: the map shows who came
  const refresh = async () => setCounts(await countData())
  useEffect(() => { refresh().catch(() => {}) }, []) // if it fails, the home screen says so

  const dirty = useRef(false)
  const reviewBack = useRef(false)
  const setDirty = (d: boolean) => { dirty.current = d }
  // Asks first when something typed would be lost.
  const leave = () => !dirty.current || confirm(t.add.confirmLeave)
  const go = (next: Screen, note = '') => {
    if (!leave()) return
    reviewBack.current = next === 'review' && screen === 'person' && person.from === 'review' // back from Update: the review carries on
    dirty.current = false
    setMessage(note); setScreen(next)
    if (['tasks', 'projects', 'people', 'settings', 'help', 'add', 'newTask'].includes(next)) setMapTask(0) // the task stays on the map only while you work on it
    if (next !== 'map') setArrived(null)
  }
  const openPerson = (id: number, from: typeof person.from, edit = false) => { setPerson({ id, from, edit }); setSelected({ person: id }); go('person') }
  useEffect(() => { window.scrollTo(0, 0) }, [screen])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])

  const openTask = (id: number) => { setTask(id); go('task') }
  const askPerson = (id: number) => { setAskWho(id); setHelpFrom(screen === 'map' ? 'map' : 'tasks'); go('newTask') }
  const taskSaved = async (id: number) => {
    dirty.current = false; refresh().catch(() => {}); triedOut('task')
    const who = askWho; setAskWho(0)
    const need = who ? (await getTask(id).catch(() => undefined))?.needs.find((n) => [...n.matches, ...n.dormant].some((m) => m.person.id === who)) : undefined
    setTask(id)
    if (need) { setAskFrom('task'); setAsk({ taskId: id, skillId: need.skillId, personId: who }); go('ask') } else if (who) go('task', t.profile.noMatch); else { setSelected(null); setMapTask(id); go('map') } // the map shows who can help
  }
  if (screen === 'map') return <Home arrived={arrived} refresh={() => { refresh().catch(() => {}) }} saved={counts.people} selected={selected} select={setSelected} go={(next) => { setHelpFrom('map'); go(next) }} openPerson={(id, edit) => openPerson(id, 'map', edit)} askPerson={(id) => askPerson(id)} openTask={openTask} taskId={mapTask} closeTask={() => setMapTask(0)} openIntro={(id) => openIntro(id, 'map')} askFor={(personId, skillId) => { setAsk({ taskId: mapTask, skillId, personId }); setTask(mapTask); setAskFrom('map'); go('ask') }} />
  const back = screen === 'person' ? person.from : screen === 'together' ? 'person' : screen === 'project' ? projectFrom : screen === 'addPerson' ? (skill ? 'task' : 'people') : screen === 'ask' ? askFrom : screen === 'task' ? 'tasks' : screen === 'newTask' ? helpFrom : screen === 'introduce' ? intro.from : 'map'
  // A first real person removes the sample, and a sample task with it: then show the person instead.
  const saved = async (id: number) => { dirty.current = false; if (skill && await getTask(task).catch(() => undefined)) go('task', t.task.added); else openPerson(id, 'people') }
  return (
    <main class="page">
      <button type="button" class="pill" onClick={() => go(back)}><span aria-hidden="true">‹ </span>{t.screens[back]}</button>
      {!['person', 'together', 'project', 'introduce'].includes(screen) && <h1>{t.screens[screen]}</h1>}
      {screen === 'settings' && <Settings counts={counts} refresh={refresh} />}
      {screen === 'people' && <People message={message} openPerson={(id) => openPerson(id, 'people')} onAdd={() => { setSkill(''); go('addPerson') }} />}
      {screen === 'person' && <Profile id={person.id} edit={person.edit} onAsk={() => askPerson(person.id)} setDirty={setDirty} openPerson={(id) => openPerson(id, person.from)} openTogether={() => go('together')} openIntro={(id) => openIntro(id, 'person')}
        onDeleted={() => { dirty.current = false; setSelected(null); refresh().catch(() => {}); go(person.from, t.person.deleted) }} />}
      {screen === 'together' && <Together id={person.id} openProject={(id) => { setProject(id); setProjectFrom('together'); go('project') }} />}
      {screen === 'projects' && <Projects message={message} openProject={(id) => { setProject(id); setProjectFrom('projects'); go('project') }} onAdd={() => go('add')} />}
      {screen === 'project' && <ProjectPage id={project} setDirty={setDirty} openPerson={(id) => openPerson(id, projectFrom === 'projects' ? 'people' : person.from)} onShow={(people, label) => { setSelected({ people, label }); go('map') }} />}
      {screen === 'addPerson' && <PersonForm skill={skill} setDirty={setDirty} onSaved={(id) => { refresh().catch(() => {}); saved(id) }} onCancel={() => go(back)} />}
      {screen === 'tasks' && <Tasks message={message} openTask={openTask} onNew={() => { setHelpFrom('tasks'); go('newTask') }} />}
      {screen === 'newTask' && <NewTask setDirty={setDirty} onSettings={() => go('settings')} onSaved={taskSaved} />}
      {screen === 'task' && <TaskPage id={task} message={message} openPerson={(id) => openPerson(id, 'task')} addPerson={(s) => { setSkill(s); go('addPerson') }} askPerson={(personId, skillId) => { setAskFrom('task'); setAsk({ taskId: task, skillId, personId }); go('ask') }} showOnMap={() => { setSelected(null); setMapTask(task); go('map') }} onDeleted={() => go('tasks', t.task.deleted)} />}
      {screen === 'help' && <Help />}
      {screen === 'review' && <Review resume={reviewBack.current} message={message} openPerson={(id) => openPerson(id, 'review', true)} onDone={() => go('map')} />}
      {screen === 'introduce' && <IntroducePage id={intro.id} onDone={(text, people) => { setSelected({ people, label: text }); setArrived({ text, after: Infinity }); go('map') }} />}
      {screen === 'ask' && <AskPage ask={ask} setDirty={setDirty} onSettings={() => go('settings')} />}
      {screen === 'add' && <AddProject setDirty={setDirty} onSettings={() => go('settings')}
        onSaved={(n, projects, after) => { dirty.current = false; refresh().catch(() => {}); setArrived({ text: t.add.added(n, projects), after }); go('map') }} />}
    </main>
  )
}
