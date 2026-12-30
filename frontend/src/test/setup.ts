import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { useMethodCatalogue } from '../methods';
import { methodsFixture } from './fixtures';
import { applyTokens } from './tokens';

// The method list comes from the backend; tests use a saved copy of the real response (src/test/fixtures/methods.json).
useMethodCatalogue.setState({ entries: methodsFixture.methods, status: 'ready' });

// The colour tokens of index.css, as in a browser: canvases read them from the document.
applyTokens();

afterEach(() => cleanup());
