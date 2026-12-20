// Regenerates public/privacy.html and public/terms.html from src/data/legalContent.ts.
// Usage: npm run legal:generate
import fs from 'node:fs';
import path from 'node:path';
import { renderLegalPage, type LegalPageKind } from '../src/utils/legalPages.ts';

for (const kind of ['privacy', 'terms'] as LegalPageKind[]) {
  const file = path.resolve(`public/${kind}.html`);
  const next = renderLegalPage(fs.readFileSync(file, 'utf8'), kind);
  fs.writeFileSync(file, next);
  console.log(`updated ${file}`);
}
