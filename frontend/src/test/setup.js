import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;

Object.defineProperty(window, 'scrollTo', { value: jest.fn(), writable: true });
Object.defineProperty(navigator, 'clipboard', {
  value: { writeText: jest.fn() },
  configurable: true,
});
