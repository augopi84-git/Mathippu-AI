import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateTechnicalSignal, classifyTechnicalSignal } from '../src/utils/stockSignalService.js';

test('classifies bullish and bearish trends only with RSI confirmation', () => {
  assert.equal(classifyTechnicalSignal(12, 10, 55), 'BUY');
  assert.equal(classifyTechnicalSignal(8, 10, 45), 'SELL');
  assert.equal(classifyTechnicalSignal(12, 10, 72), 'HOLD');
  assert.equal(classifyTechnicalSignal(8, 10, 28), 'HOLD');
  assert.equal(classifyTechnicalSignal(10, 10, 50), 'HOLD');
});

test('requires enough completed candles before calculating indicators', () => {
  assert.throws(
    () => calculateTechnicalSignal(Array.from({ length: 21 }, (_, index) => ({ close: index + 1 }))),
    /At least 22 completed 15-minute candles/
  );
});

test('calculates a confirmed bullish signal from a rising 15-minute series', () => {
  const closes = Array.from(
    { length: 50 },
    (_, index) => 100 + Math.floor(index / 3) * 0.2 + [0, 0.3, 0.6][index % 3]
  );
  const signal = calculateTechnicalSignal(closes.map((close) => ({ close })));

  assert.equal(signal.action, 'BUY');
  assert.ok(signal.rsi >= 50 && signal.rsi < 70);
});
