import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import {
  assignSemanticColumnRoles,
  dotProduct,
  sanitizeSemanticHeaders,
  SEMANTIC_MODEL_ID,
  SEMANTIC_ROLE_PROTOTYPES,
  SemanticColumnRole,
} from './localSemanticClassifier';

describe('Intelligence Upgrade Phase 3 — Local Semantic Header Classifier', () => {
  it('sanitizes headers by stripping PAN, TAN, email, 6+ digit strings, and >60 char labels', () => {
    const raw = [
      'Realized Gain',
      'ABCDE1234F',
      'BLRM12345A',
      'investor@example.com',
      'Folio 123456',
      'Account 9876543210',
      '12345.67',
      'A',
      '  ',
      'A'.repeat(61),
      'Exit Date',
      'Realized Gain', // duplicate
    ];

    assert.deepEqual(sanitizeSemanticHeaders(raw), ['Realized Gain', 'Exit Date']);
  });

  it('assigns distinct roles by highest cosine similarity and filters below 0.48 threshold', () => {
    const emptyProto: Record<SemanticColumnRole, number[][]> = {
      pnlCol: [[1, 0, 0, 0]],
      buyValueCol: [[0, 1, 0, 0]],
      sellValueCol: [[0, 0, 1, 0]],
      buyDateCol: [[0, 0, 0, 1]],
      sellDateCol: [[0.7, 0.7, 0, 0]],
      holdingDaysCol: [[0, 0, 0.7, 0.7]],
      assetCol: [[0.5, 0, 0.5, 0]],
    };

    const headers = ['Net Realization', 'Cost Basis', 'Too Weak', 'Sale Day'];
    const vectors = [
      [0.98, 0.05, 0, 0], // pnlCol (~0.98)
      [0.05, 0.99, 0, 0], // buyValueCol (~0.99)
      [0.1, 0.1, 0.1, 0.1], // below 0.48 for all roles
      [0.65, 0.72, 0, 0], // sellDateCol (~0.959)
    ];

    const { mapping, confidenceByRole } = assignSemanticColumnRoles(headers, vectors, emptyProto, 0.48);

    assert.equal(mapping.pnlCol, 'Net Realization');
    assert.equal(mapping.buyValueCol, 'Cost Basis');
    assert.equal(mapping.sellDateCol, 'Sale Day');
    assert.equal(mapping.sellValueCol, undefined);
    assert.ok((confidenceByRole.pnlCol ?? 0) >= 0.9);
    assert.ok((confidenceByRole.buyValueCol ?? 0) >= 0.9);
    assert.ok((confidenceByRole.sellDateCol ?? 0) >= 0.9);
  });

  it('never assigns the same header to two roles even if both exceed threshold', () => {
    const proto: Record<SemanticColumnRole, number[][]> = {
      pnlCol: [[1, 0]],
      buyValueCol: [[0.9, 0.1]],
      sellValueCol: [[0, 1]],
      buyDateCol: [[0, 1]],
      sellDateCol: [[0, 1]],
      holdingDaysCol: [[0, 1]],
      assetCol: [[0, 1]],
    };

    const { mapping } = assignSemanticColumnRoles(['Shared Col'], [[1, 0]], proto, 0.48);
    assert.equal(mapping.pnlCol, 'Shared Col');
    assert.equal(mapping.buyValueCol, undefined);
  });

  it('computes dotProduct accurately and keeps all 7 prototype role definitions populated', () => {
    assert.equal(dotProduct([0.6, 0.8], [0.6, 0.8]), 1);
    assert.equal(SEMANTIC_MODEL_ID, 'Xenova/all-MiniLM-L6-v2');
    const roles: SemanticColumnRole[] = [
      'pnlCol',
      'buyValueCol',
      'sellValueCol',
      'buyDateCol',
      'sellDateCol',
      'holdingDaysCol',
      'assetCol',
    ];
    for (const r of roles) {
      assert.ok(SEMANTIC_ROLE_PROTOTYPES[r].length >= 3);
    }
  });

  it('keeps @huggingface/transformers strictly lazy-loaded (zero top-level imports)', () => {
    const classifierSrc = fs.readFileSync('src/parsers/localSemanticClassifier.ts', 'utf8');
    const importHubSrc = fs.readFileSync('src/components/modules/ImportHubModule.tsx', 'utf8');

    assert.equal(
      /^import\s+.*from\s+['"]@huggingface\/transformers['"]/m.test(classifierSrc),
      false,
    );
    assert.ok(classifierSrc.includes("await import('@huggingface/transformers')"));
    assert.equal(
      /^import\s+(?!type\b).*localSemanticClassifier/m.test(importHubSrc),
      false,
    );
    assert.ok(importHubSrc.includes("import(\n        '../../parsers/localSemanticClassifier'") || importHubSrc.includes("import('../../parsers/localSemanticClassifier')"));
  });
});
