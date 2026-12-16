import { SectionTitle } from '../components/ui'

const topics: [string, string[]][] = [
  ['Dashboard', [
    'Recent Files shows the last eight cases, sequences, trees, notes and spreads you opened.',
    'Search Database looks across everything: case number, sequence ID, tree ID, spread ID, last name or first name.',
    'Click the GeneThread logo from anywhere to return here.',
  ]],
  ['Spreads', [
    'A spread is a workspace of tabs: sequences, case files, notes and trees side by side.',
    'ADD opens existing records in new tabs; CREATE makes new ones. The first thing added to a new spread replaces its blank tab.',
    'Drag tabs to reorder them. TAB buttons close, save or print the current tab; SPREAD buttons close, save or print the whole spread.',
    'Spread print lets you tick which tabs to include, previews the PDF, and can add it to the print spool (see User Settings).',
    'Saved spreads reopen exactly as you left them.',
  ]],
  ['Notes', [
    'Notes are edited in a normal rich-text view and saved as Markdown (.md). Use the formatting buttons or switch to “Markdown source”.',
  ]],
  ['Sequence Library', [
    'Upload FASTA, FASTQ, BAM, CRAM, VCF/gVCF or STR/SNP marker tables (CSV/TSV), optionally gzip-compressed.',
    'Every file is checksummed (SHA-256) and never overwritten. FASTA files are indexed so even whole-genome assemblies can be browsed region by region.',
    'In the viewer choose a contig, jump to a position, change the window, or click the GC-content strip to jump.',
    'GeneThread does not sequence DNA and similarity displays are screening aids, not identity conclusions.',
  ]],
  ['Case Catalog', ['Case files from law enforcement are uploaded as PDFs and viewed with zoom controls.']],
  ['Tree Library', [
    'Add Member places a new family-member card. Click a card to edit birth/death dates and places, living or deceased status, marital status and notes.',
    'Drag from the dots on a card’s edges to another card to create a connection (parent, spouse, ex-spouse, sibling, step-relations, aunt/uncle, cousin and more).',
    'Every connection carries an evidence state (documented, genetically supported, hypothesized, disputed, unknown) shown by line style. Multiple marriages and divorces are separate connections with dates.',
  ]],
  ['Roles', [
    'Users work with cases, sequences, notes, trees and spreads, and can edit what they created.',
    'Site managers have universal permissions, including deleting records, managing users and the backend (Admin Login in the footer).',
  ]],
]

export default function Help() {
  return (
    <div className="px-8 py-6 max-w-[980px]">
      {topics.map(([title, items]) => (
        <section key={title} className="mb-8">
          <SectionTitle>{title}</SectionTitle>
          <ul className="list-disc pl-10 space-y-1.5 text-[14px]">{items.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}
