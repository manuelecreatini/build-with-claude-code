/**
 * The nine phases as told on the homepage, one per stage of the 3D workbench (src/scene/bench.ts).
 * Times, outputs and gates summarise the table at the top of each phase page;
 * tests/unit/path.test.ts fails if the gates or the times drift from those tables.
 */
import type { Locale } from '~/lib/i18n';

export interface PathPhase {
  title: string;
  text: string;
  /** What exists at the end of the phase. */
  output: string;
  time: string;
  /** Gate label ("G1", "G5 + G6"), or null when the phase has none. */
  gate: string | null;
}

export const PATH: Record<Locale, PathPhase[]> = {
  en: [
    {
      title: 'Setup',
      text: 'Install the tools, connect GitHub and create the project. You do most of it once.',
      output: 'A private repository, CLAUDE.md, skills configured',
      time: '1–2 hours the first time, then 10–15 minutes',
      gate: null,
    },
    {
      title: 'Preliminary spec',
      text: 'Dictate the idea without technical filters. Claude turns it into a first structured draft.',
      output: 'The raw transcript and a draft spec with open questions',
      time: '30–90 minutes',
      gate: 'G1',
    },
    {
      title: 'Discovery',
      text: 'Take every open decision with /wayfinder, one question at a time, and write down why.',
      output: 'A map with every decision closed, and a record of each one',
      time: '3–15 short sessions, usually 1–5 days',
      gate: 'G2',
    },
    {
      title: 'Spec and architecture',
      text: 'Turn the decisions into a single source of truth: what you build, how, and what stays out.',
      output: 'Product spec v1.0 and the architecture document',
      time: '2–4 hours, plus reading time',
      gate: 'G3',
    },
    {
      title: 'Build phases',
      text: 'Cut the product into vertical slices. Each one goes through data, logic, interface and tests.',
      output: '10–50 ordered GitHub issues with their dependencies',
      time: '1–2 hours',
      gate: 'G4',
    },
    {
      title: 'The build loop',
      text: 'Build one slice at a time: plan, implement, review, document, merge, hand off. Then the next.',
      output: 'A merged pull request with green tests for every slice',
      time: '1–3 hours of your time per slice',
      gate: 'G5 + G6',
    },
    {
      title: 'Integration',
      text: 'Check that the slices work as one product: complete journeys, security and quality.',
      output: 'An integration review and a Go/No-Go decision',
      time: 'Half a day to two days',
      gate: 'G7',
    },
    {
      title: 'Deploy and launch',
      text: 'Move to production in a way you can observe and undo: domain, backups, monitoring, rollback.',
      output: 'The product online, with alerts and runbooks',
      time: 'Half a day to a full day',
      gate: 'G7',
    },
    {
      title: 'Post-launch',
      text: 'Turn bugs and feedback into small, safe changes. Every one goes through the same loop.',
      output: 'Versioned releases and a weekly review',
      time: '30–45 minutes of review a week, plus the development work',
      gate: 'G5 + G6',
    },
  ],
  it: [
    {
      title: 'Setup',
      text: 'Installa gli strumenti, collega GitHub e crea il progetto. Gran parte si fa una volta sola.',
      output: 'Un repository privato, CLAUDE.md, skill configurate',
      time: '1–2 ore la prima volta, poi 10–15 minuti',
      gate: null,
    },
    {
      title: 'Spec preliminare',
      text: "Detta l’idea senza filtri tecnici. Claude la trasforma in una prima bozza strutturata.",
      output: 'La trascrizione grezza e una bozza di spec con le domande aperte',
      time: '30–90 minuti',
      gate: 'G1',
    },
    {
      title: 'Discovery',
      text: 'Prendi ogni decisione aperta con /wayfinder, una domanda alla volta, e scrivi il perché.',
      output: 'Una mappa con tutte le decisioni chiuse e registrate',
      time: '3–15 sessioni brevi, di solito 1–5 giorni',
      gate: 'G2',
    },
    {
      title: 'Spec e architettura',
      text: "Trasforma le decisioni in un’unica fonte di verità: cosa costruisci, come e cosa resta fuori.",
      output: 'La spec di prodotto v1.0 e il documento di architettura',
      time: '2–4 ore, più il tempo di lettura',
      gate: 'G3',
    },
    {
      title: 'Build phase',
      text: 'Taglia il prodotto in fette verticali. Ognuna attraversa dati, logica, interfaccia e test.',
      output: '10–50 issue GitHub ordinate, con le loro dipendenze',
      time: '1–2 ore',
      gate: 'G4',
    },
    {
      title: 'Il build loop',
      text: 'Costruisci una fetta alla volta: piano, implementazione, review, documentazione, merge, handoff. Poi la prossima.',
      output: 'Una pull request unita, con i test verdi, per ogni fetta',
      time: '1–3 ore del tuo tempo per fetta',
      gate: 'G5 + G6',
    },
    {
      title: 'Integrazione',
      text: 'Verifica che le fette funzionino come un solo prodotto: percorsi completi, sicurezza, qualità.',
      output: 'Una review di integrazione e la decisione Go/No-Go',
      time: 'Da mezza giornata a due giorni',
      gate: 'G7',
    },
    {
      title: 'Deploy e lancio',
      text: 'Vai in produzione in modo osservabile e reversibile: dominio, backup, monitoraggio, rollback.',
      output: 'Il prodotto online, con alert e runbook',
      time: 'Da mezza giornata a una giornata',
      gate: 'G7',
    },
    {
      title: 'Post-lancio',
      text: 'Trasforma bug e feedback in modifiche piccole e sicure. Ognuna passa dallo stesso loop.',
      output: 'Release versionate e una review settimanale',
      time: '30–45 minuti a settimana di review, più il lavoro di sviluppo',
      gate: 'G5 + G6',
    },
  ],
};

/** The eight steps of the build loop and who acts in each one (phases/f5/step-N). */
export const LOOP: Record<Locale, { as: 'claude' | 'you' | 'gate'; gate?: number; title: string }[]> = {
  en: [
    { as: 'gate', gate: 5, title: 'Approve the plan' },
    { as: 'claude', title: 'Implement, with tests' },
    { as: 'you', title: 'Human action, when needed' },
    { as: 'claude', title: 'Review and test' },
    { as: 'claude', title: 'Update the docs' },
    { as: 'gate', gate: 6, title: 'Accept and merge' },
    { as: 'you', title: 'Hand off with /handoff' },
    { as: 'you', title: 'Clear the context' },
  ],
  it: [
    { as: 'gate', gate: 5, title: 'Approva il piano' },
    { as: 'claude', title: 'Implementa, con i test' },
    { as: 'you', title: 'Intervento umano, se serve' },
    { as: 'claude', title: 'Review e test' },
    { as: 'claude', title: 'Aggiorna i documenti' },
    { as: 'gate', gate: 6, title: 'Accetta e fai il merge' },
    { as: 'you', title: 'Handoff con /handoff' },
    { as: 'you', title: 'Pulisci il contesto' },
  ],
};
