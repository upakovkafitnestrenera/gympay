import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPLASH_SPIN_MS,
  SPLASH_SPIN_TURNS,
  easeOutCubic,
  splashSpinAngle,
} from '../js/splash-coin.js';

const FULL_TURN = Math.PI * 2;

test('вращение монеты: 4 полных оборота и точная остановка лицом вперёд', () => {
  assert.equal(SPLASH_SPIN_TURNS, 4);
  assert.equal(splashSpinAngle(-100), 0);
  assert.equal(splashSpinAngle(0), 0);
  assert.equal(splashSpinAngle(SPLASH_SPIN_MS / 2), 4 * FULL_TURN * easeOutCubic(0.5));
  assert.equal(splashSpinAngle(SPLASH_SPIN_MS), 4 * FULL_TURN);
  assert.equal(splashSpinAngle(SPLASH_SPIN_MS + 500), 4 * FULL_TURN);
  // итоговый угол кратен 2π — монета смотрит ровно вперёд
  const finalAngle = splashSpinAngle(SPLASH_SPIN_MS);
  assert.ok(Math.abs(Math.cos(finalAngle) - 1) < 1e-12);
  assert.ok(Math.abs(Math.sin(finalAngle)) < 1e-12);
});

test('вращение монеты: монотонно и с замедлением к концу', () => {
  let prev = -1;
  let prevStep = Infinity;
  const steps = 40;
  for (let i = 0; i <= steps; i += 1) {
    const angle = splashSpinAngle((SPLASH_SPIN_MS * i) / steps);
    assert.ok(angle >= prev, 'угол не должен уменьшаться');
    if (i > 0) {
      const step = angle - prev;
      assert.ok(step <= prevStep + 1e-9, 'шаг должен уменьшаться (замедление)');
      prevStep = step;
    }
    prev = angle;
  }
});

test('вращение монеты: большая часть оборотов проходит в первой половине', () => {
  const half = splashSpinAngle(SPLASH_SPIN_MS / 2) / (SPLASH_SPIN_TURNS * FULL_TURN);
  assert.ok(half > 0.8 && half < 1, `ожидается > 0.8 оборота, получено ${half}`);
});
