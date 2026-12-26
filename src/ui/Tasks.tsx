import { useEffect, useState } from 'preact/hooks'
import { listTasks, type Task } from '../data'
import { t } from './strings'

export function Tasks({ message, openTask, onNew }: { message: string; openTask: (id: number) => void; onNew: () => void }) {
  const [tasks, setTasks] = useState<Task[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => { listTasks().then(setTasks, () => setFailed(true)) }, [])
  return (
    <>
      {message && <p role="status" class="message">{message}</p>}
      {failed && <p role="alert">{t.loadFailed}</p>}
      {tasks && !tasks.length && <p class="soft">{t.placeholder.tasks}</p>}
      <button type="button" class="pill" onClick={onNew}>{t.actions.getHelp}</button>
      {!!tasks?.length && (
        <ul class="leaf people">
          {tasks.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => openTask(x.id)}>
                <span><strong class="short">{x.description}</strong><span class="soft">{[x.status === 'done' && t.task.done, t.task.skills(x.skillIds.length), t.date(x.date)].filter(Boolean).join(' · ')}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
