import type { ReactNode } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { clipKey, type Highlight } from './reel'

function Row({
  id,
  label,
  disabled,
  children,
}: {
  id: string
  label: string
  disabled: boolean
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled })
  return (
    <div
      ref={setNodeRef}
      className={'reel-row' + (isDragging ? ' dragging' : '')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        type="button"
        className="reel-grip"
        ref={setActivatorNodeRef}
        disabled={disabled}
        {...attributes}
        {...listeners}
        aria-label={label}
        title="Drag to reorder. Or press Space, use the arrow keys and press Space again."
      >
        <GripVertical size={18} aria-hidden="true" />
      </button>
      {children}
    </div>
  )
}

export function SortableClips({
  clips,
  busy,
  move,
  children,
}: {
  clips: Highlight[]
  busy: boolean
  move: (from: number, to: number) => void
  children: (clip: Highlight, index: number) => ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = clips.map((clip) => (clip.customId ? 'custom-' : 'peak-') + clipKey(clip))
  const position = (id: string | number) => ids.indexOf(String(id)) + 1
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Press Space to pick up a clip. Use the up and down arrows to move it. Press Space to drop or Escape to cancel.',
        },
        announcements: {
          onDragStart: ({ active }) =>
            'Picked up clip ' + position(active.id) + ' of ' + clips.length + '.',
          onDragOver: ({ over }) =>
            over ? 'Position ' + position(over.id) + ' of ' + clips.length + '.' : undefined,
          onDragEnd: ({ over }) =>
            over
              ? 'Dropped at position ' + position(over.id) + ' of ' + clips.length + '.'
              : 'Move cancelled.',
          onDragCancel: () => 'Move cancelled.',
        },
      }}
      onDragEnd={({ active, over }) => {
        if (!busy && over && active.id !== over.id) move(position(active.id) - 1, position(over.id) - 1)
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="reel-clips">
          <fieldset disabled={busy} className="reel-track" aria-label="Clips">
            {clips.map((clip, i) => (
              <Row
                key={ids[i]}
                id={ids[i]}
                label={'Reorder clip ' + (i + 1) + ', ' + clip.title}
                disabled={busy || clips.length < 2}
              >
                {children(clip, i)}
              </Row>
            ))}
          </fieldset>
        </div>
      </SortableContext>
    </DndContext>
  )
}
