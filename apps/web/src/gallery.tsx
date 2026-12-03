// /design-system — the T108 component gallery for Neon's live check and the owner's visual review (MS-02 S0).
// Every sample is synthetic. Copy comes from the bilingual catalogs (packages/i18n); token values from @pc/ui.
import type { MessageKey } from '@pc/i18n';
import {
  Button,
  CalmState,
  ChipGroup,
  Combobox,
  ConfirmDialog,
  DualDatePicker,
  QuietCounter,
  SEMANTIC_COLORS,
  Skeleton,
  StatusMessage,
  Tabs,
  TextField,
  Tooltip,
  WhoSeesThis,
  type DualDate,
  type SemanticColor,
} from '@pc/ui';
import { useState, type ReactNode } from 'react';
import { useLocale, useT } from './i18n-context.js';

// Synthetic people for the picker — not real names of anyone, and never real data (MS-00..03).
const SAMPLE_PEOPLE = [
  { value: 'p1', label: 'أَحمد التجريبي' },
  { value: 'p2', label: 'مريم الاختبار' },
  { value: 'p3', label: 'يوسف المثال' },
  { value: 'p4', label: 'فاطمة النموذج' },
  { value: 'p5', label: 'مصطفى العيّنة' },
  { value: 'p6', label: 'Test Student' },
  { value: 'p7', label: 'Sample Learner' },
];

const TYPE_SCALE = [
  ['type.display', 'text-display'],
  ['type.title.lg', 'text-title-lg'],
  ['type.title.md', 'text-title-md'],
  ['type.body.lg', 'text-body-lg'],
  ['type.body.md', 'text-body-md'],
  ['type.body.sm', 'text-body-sm'],
  ['type.label', 'text-label'],
  ['type.numeric', 'text-numeric tabular-nums'],
] as const;

const KIN = [
  ['color.kin.teal', 'circle'],
  ['color.kin.coral', 'triangle'],
  ['color.kin.indigo', 'square'],
  ['color.kin.amber', 'star'],
  ['color.kin.green', 'leaf'],
  ['color.kin.rose', 'rhombus'],
  ['color.kin.slate', 'hexagon'],
  ['color.kin.olive', 'wave'],
] as const;

const SHAPES: Readonly<Record<(typeof KIN)[number][1], string>> = {
  circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  triangle: 'M12 3.5l9 16H3z',
  square: 'M4 4h16v16H4z',
  star: 'M12 2l2.6 3.6 4.4-.6-.6 4.4L22 12l-3.6 2.6.6 4.4-4.4-.6L12 22l-2.6-3.6-4.4.6.6-4.4L2 12l3.6-2.6-.6-4.4 4.4.6z',
  leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15z',
  rhombus: 'M12 2l9 10-9 10-9-10z',
  hexagon: 'M7 3h10l5 9-5 9H7l-5-9z',
  wave: 'M2 15c3-6 6-6 10 0s7 6 10 0v6H2z',
};

function Section({ id, titleKey, children }: { readonly id: string; readonly titleKey: MessageKey; readonly children: ReactNode }) {
  const tr = useT();
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-md rounded-md border border-border-subtle bg-bg-surface p-lg [box-shadow:var(--elevation-1)]">
      <h2 id={`${id}-title`} className="text-title-md text-text-primary">
        {tr(titleKey)} <span className="text-body-sm text-text-muted" dir="ltr">{id.toUpperCase()}</span>
      </h2>
      {children}
    </section>
  );
}

const cssVar = (name: string) => `var(--${name.replace(/\./g, '-')})`;

function TokenSwatches() {
  const tr = useT();
  const names = Object.keys(SEMANTIC_COLORS).filter((n) => !n.startsWith('color.kin.')) as SemanticColor[];
  return (
    <section id="tokens" aria-labelledby="tokens-title" className="flex flex-col gap-md rounded-md border border-border-subtle bg-bg-surface p-lg">
      <h2 id="tokens-title" className="text-title-md text-text-primary">{tr('ds.tokens.title')}</h2>
      <ul className="grid gap-sm medium:grid-cols-2 expanded:grid-cols-3">
        {names.map((name) => (
          <li key={name} className="flex items-center gap-sm">
            <span aria-hidden="true" className="size-10 shrink-0 rounded-sm border border-border-strong" style={{ background: cssVar(name) }} />
            <span className="flex flex-col">
              <code dir="ltr" className="text-body-sm text-text-primary">{name}</code>
              <span dir="ltr" className="text-body-sm text-text-secondary tabular-nums">
                {SEMANTIC_COLORS[name].light} · {SEMANTIC_COLORS[name].dark}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <h3 className="text-label text-text-primary">{tr('ds.kin.title')}</h3>
      <ul className="flex flex-wrap gap-md">
        {KIN.map(([name, shape]) => (
          <li key={name} className="flex flex-col items-center gap-2xs">
            <svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" style={{ color: cssVar(name) }}>
              <path d={SHAPES[shape]} fill="currentColor" />
            </svg>
            <code dir="ltr" className="text-body-sm text-text-secondary">{name.replace('color.kin.', '')}</code>
          </li>
        ))}
      </ul>
      <h3 className="text-label text-text-primary">{tr('ds.type.title')}</h3>
      <ul className="flex flex-col gap-sm">
        {TYPE_SCALE.map(([token, cls]) => (
          <li key={token} className="flex flex-wrap items-baseline gap-md">
            <code dir="ltr" className="w-32 shrink-0 text-body-sm text-text-muted">{token}</code>
            <span className={`${cls} text-text-primary`}>{tr('ds.type.sample')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DesignSystemGallery() {
  const tr = useT();
  const locale = useLocale();
  const [attendance, setAttendance] = useState<string[]>(['present']);
  const [subjects, setSubjects] = useState<string[]>(['math', 'arabic']);
  const [person, setPerson] = useState<string | null>(null);
  const [date, setDate] = useState<DualDate | null>({ iso: '2026-10-27', inputCalendar: 'gregory' });
  const [saved, setSaved] = useState(true);
  const [deleted, setDeleted] = useState(false);

  return (
    <div className="flex flex-col gap-lg">
      <header className="flex flex-col gap-xs">
        <h1 className="text-title-lg text-text-primary">{tr('ds.title')}</h1>
        <p className="max-w-prose text-body-md text-text-secondary">{tr('ds.intro')}</p>
      </header>

      <Section id="cmp-01" titleKey="ds.cmp01.title">
        <div className="flex flex-wrap items-start gap-sm">
          <Button>{tr('ds.button.save')}</Button>
          <Button variant="secondary">{tr('ds.button.preview')}</Button>
          <Button variant="quiet">{tr('ds.button.details')}</Button>
          <Button loading loadingLabel={tr('ds.button.saving')}>{tr('ds.button.save')}</Button>
          <Button unavailableReason={tr('ds.button.unavailable_reason')}>{tr('ds.button.send')}</Button>
        </div>
      </Section>

      <Section id="cmp-02" titleKey="ds.cmp02.title">
        <ChipGroup
          label={tr('ds.chips.attendance')}
          mode="single"
          value={attendance}
          onChange={setAttendance}
          options={[
            { value: 'present', label: tr('ds.chips.present') },
            { value: 'absent', label: tr('ds.chips.absent') },
            { value: 'late', label: tr('ds.chips.late') },
          ]}
        />
        <ChipGroup
          label={tr('ds.chips.subjects')}
          mode="multiple"
          value={subjects}
          onChange={setSubjects}
          options={[
            { value: 'math', label: tr('ds.chips.math') },
            { value: 'science', label: tr('ds.chips.science') },
            { value: 'arabic', label: tr('ds.chips.arabic') },
          ]}
        />
      </Section>

      <Section id="cmp-03" titleKey="ds.cmp03.title">
        <div className="grid gap-md medium:grid-cols-2">
          <TextField label={tr('ds.field.name')} hint={tr('ds.field.name_hint')} kind="name" defaultValue="مريم الاختبار" />
          <TextField label={tr('auth.email')} kind="email" defaultValue="test.user@example.test" />
          <TextField label={tr('ds.field.code')} kind="code" defaultValue="ST-0042" error={tr('ds.field.code_error')} />
        </div>
      </Section>

      <Section id="cmp-04" titleKey="ds.cmp04.title">
        <Combobox label={tr('ds.combo.label')} options={SAMPLE_PEOPLE} value={person} onChange={setPerson} emptyText={tr('ds.combo.empty')} className="max-w-[28rem]" />
      </Section>

      <Section id="cmp-05" titleKey="ds.cmp05.title">
        <DualDatePicker
          label={tr('ds.date.label')}
          value={date}
          onChange={setDate}
          weekStartsOn={0}
          locale={locale}
          className="max-w-[28rem]"
          labels={{
            gregorian: tr('ds.date.gregorian'),
            hijri: tr('ds.date.hijri'),
            textEntry: tr('ds.date.text_entry'),
            textEntryHint: tr('ds.date.text_hint'),
            invalidDate: tr('ds.date.invalid'),
            previousMonth: tr('ds.date.previous_month'),
            nextMonth: tr('ds.date.next_month'),
          }}
        />
        {date && (
          <p className="text-body-sm text-text-secondary">
            {tr('ds.date.selected')}: <bdi dir="ltr" className="tabular-nums">{date.iso}</bdi> · {tr('ds.date.input_calendar')}:{' '}
            {tr(date.inputCalendar === 'gregory' ? 'ds.date.gregorian' : 'ds.date.hijri')}
          </p>
        )}
      </Section>

      <Section id="cmp-07" titleKey="ds.cmp07.title">
        <Tabs
          label={tr('ds.tabs.label')}
          items={[
            { id: 'summary', label: tr('ds.tabs.summary'), content: <p className="text-body-md text-text-secondary">{tr('ds.tabs.summary_body')}</p> },
            { id: 'attendance', label: tr('ds.tabs.attendance'), content: <p className="text-body-md text-text-secondary">{tr('ds.tabs.attendance_body')}</p> },
            { id: 'notes', label: tr('ds.tabs.notes'), content: <p className="text-body-md text-text-secondary">{tr('ds.tabs.notes_body')}</p> },
          ]}
        />
      </Section>

      <Section id="cmp-12" titleKey="ds.cmp12.title">
        <CalmState title={tr('ds.calm.title')} body={tr('ds.calm.body')} headingLevel={3} action={<Button>{tr('ds.calm.action')}</Button>} />
      </Section>

      <Section id="cmp-13" titleKey="ds.cmp13.title">
        <Skeleton label={tr('ds.skeleton.label')} lines={3} className="max-w-[28rem]" />
      </Section>

      <Section id="cmp-14" titleKey="ds.cmp14.title">
        <StatusMessage tone="info" toneLabel={tr('ds.status.info')}>{tr('ds.status.info_body')}</StatusMessage>
        {saved && (
          <StatusMessage tone="success" toneLabel={tr('ds.status.success')} onDismiss={() => setSaved(false)} dismissLabel={tr('ds.status.dismiss')}>
            {tr('ds.status.success_body')}
          </StatusMessage>
        )}
        <StatusMessage tone="warning" toneLabel={tr('ds.status.warning')}>{tr('ds.status.warning_body')}</StatusMessage>
        <StatusMessage tone="danger" toneLabel={tr('ds.status.danger')}>{tr('ds.status.danger_body')}</StatusMessage>
      </Section>

      <Section id="cmp-15" titleKey="ds.cmp15.title">
        <div className="flex flex-col items-start gap-sm">
          <ConfirmDialog
            trigger={<Button variant="secondary">{tr('ds.dialog.trigger')}</Button>}
            title={tr('ds.dialog.title')}
            description={tr('ds.dialog.body')}
            confirmLabel={tr('ds.dialog.confirm')}
            cancelLabel={tr('ds.dialog.cancel')}
            onConfirm={() => setDeleted(true)}
          />
          <div aria-live="polite" className="w-full">
            {deleted && (
              <StatusMessage tone="success" toneLabel={tr('ds.status.success')}>{tr('ds.dialog.done')}</StatusMessage>
            )}
          </div>
        </div>
      </Section>

      <Section id="cmp-16" titleKey="ds.cmp16.title">
        <div>
          <Tooltip content={tr('ds.tooltip.content')}>
            <Button variant="quiet">{tr('ds.tooltip.trigger')}</Button>
          </Tooltip>
        </div>
      </Section>

      <Section id="cmp-17" titleKey="ds.cmp17.title">
        <div className="flex flex-col gap-sm">
          <QuietCounter value={7} label={tr('ds.counter.waiting')} />
          <QuietCounter value={3} label={tr('ds.counter.overdue')} urgent urgentLabel={tr('ds.counter.urgent')} />
        </div>
      </Section>

      <Section id="cmp-19" titleKey="ds.cmp19.title">
        <div className="flex items-center gap-xs">
          <span className="text-body-md text-text-primary">{tr('ds.who.sample')}</span>
          <WhoSeesThis label={tr('ds.who.label')} audience={tr('ds.who.audience')} />
        </div>
      </Section>

      <TokenSwatches />
    </div>
  );
}
