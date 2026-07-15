import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGenerator } from '../index.js';

/* ---------- Independent validators (the lib only generates; the test validates) ---------- */

function isValidCpf(input) {
  const cpf = input.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base) => {
    const start = base.length + 1;
    let sum = 0;
    for (let i = 0; i < base.length; i++) sum += Number(base[i]) * (start - i);
    const mod = (sum * 10) % 11;
    return mod >= 10 ? 0 : mod;
  };
  return dv(cpf.slice(0, 9)) === Number(cpf[9]) && dv(cpf.slice(0, 10)) === Number(cpf[10]);
}

const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const W2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const charVal = (ch) => ch.charCodeAt(0) - 48;

function cnpjDv(base, weights) {
  let sum = 0;
  for (let i = 0; i < base.length; i++) sum += charVal(base[i]) * weights[i];
  const mod = sum % 11;
  return mod < 2 ? 0 : 11 - mod;
}

function isValidCnpj(input) {
  const cnpj = input.replace(/[^0-9A-Z]/gi, '').toUpperCase();
  if (cnpj.length !== 14) return false;
  const base = cnpj.slice(0, 12);
  const dv = cnpj.slice(12);
  if (!/^[0-9A-Z]{12}$/.test(base) || !/^\d{2}$/.test(dv)) return false;
  return cnpjDv(base, W1) === Number(dv[0]) && cnpjDv(base + cnpjDv(base, W1), W2) === Number(dv[1]);
}

/* ---------- Determinism ---------- */

test('deterministic: same seed produces the same sequence', () => {
  const a = createGenerator('seed-x');
  const b = createGenerator('seed-x');
  for (let i = 0; i < 100; i++) {
    assert.equal(a.cpf(), b.cpf());
    assert.deepEqual(a.pessoa(), b.pessoa());
  }
});

test('different seeds produce different output', () => {
  assert.notEqual(createGenerator('a').cpf(), createGenerator('b').cpf());
});

/* ---------- Valid by construction ---------- */

test('every generated CPF passes validation', () => {
  const gen = createGenerator('cpf-suite');
  for (const cpf of gen.cpf.many(5000)) {
    assert.ok(isValidCpf(cpf), `invalid CPF generated: ${cpf}`);
  }
});

test('every generated numeric CNPJ passes validation', () => {
  const gen = createGenerator('cnpj-suite');
  for (const cnpj of gen.cnpj.many(3000)) {
    assert.ok(isValidCnpj(cnpj), `invalid CNPJ: ${cnpj}`);
  }
});

test('every generated alphanumeric CNPJ passes validation', () => {
  const gen = createGenerator('cnpj-alpha-suite');
  for (let i = 0; i < 3000; i++) {
    const cnpj = gen.cnpj({ tipo: 'alfanumerico' });
    assert.ok(isValidCnpj(cnpj), `invalid alphanumeric CNPJ: ${cnpj}`);
  }
});

/* ---------- Formats (mask) ---------- */

test('masked CPF matches the format and stays valid', () => {
  const cpf = createGenerator('mask-cpf').cpf({ mask: true });
  assert.match(cpf, /^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
  assert.ok(isValidCpf(cpf));
});

test('masked CNPJ matches the format', () => {
  const cnpj = createGenerator('mask-cnpj').cnpj({ mask: true });
  assert.match(cnpj, /^[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2}$/);
});

/* ---------- Contact and location ---------- */

test('mobile number has a valid SP area code and correct format', () => {
  const phone = createGenerator('phone').celular('SP');
  assert.match(phone, /^\(\d{2}\) 9\d{4}-\d{4}$/);
  assert.ok([11, 12, 13, 14, 15, 16, 17, 18, 19].includes(Number(phone.slice(1, 3))));
});

test('postal code falls within the state (UF) range for SP', () => {
  const cep = createGenerator('cep').cep('SP');
  assert.match(cep, /^\d{5}-\d{3}$/);
  const n = Number(cep.replace('-', ''));
  assert.ok(n >= 1000000 && n <= 19999999, `CEP outside SP range: ${cep}`);
});

/* ---------- Coherent person ---------- */

test('pessoa() returns a coherent record with a valid CPF', () => {
  const gen = createGenerator('person-suite');
  for (let i = 0; i < 500; i++) {
    const p = gen.pessoa();
    assert.ok(isValidCpf(p.cpf), `invalid CPF in person: ${p.cpf}`);
    assert.match(p.email, /^[^@\s]+@[^@\s]+$/);
    assert.match(p.celular, /^\(\d{2}\) 9\d{4}-\d{4}$/);
    assert.match(p.endereco.cep, /^\d{5}-\d{3}$/);
    assert.match(p.endereco.uf, /^[A-Z]{2}$/);
    assert.ok(p.endereco.cidade.length > 0);
    assert.match(p.nascimento, /^\d{4}-\d{2}-\d{2}$/);
  }
});

/* ---------- Volume and uniqueness ---------- */

test('many({ unique: true }) produces no collisions', () => {
  const list = createGenerator('unique-suite').cpf.many(10_000, { unique: true });
  assert.equal(list.length, 10_000);
  assert.equal(new Set(list).size, list.length);
});

/* ---------- Keyed streams (order-independent) ---------- */

test('as(key) is stable regardless of how the base generator was used', () => {
  const g1 = createGenerator('base');
  const expected = g1.as('customer-42').cpf();

  const g2 = createGenerator('base');
  g2.cpf(); g2.cpf(); g2.nome(); // consume the base generator in a completely different order
  const actual = g2.as('customer-42').cpf();

  assert.equal(actual, expected);
});

test('as(key) with different keys are independent', () => {
  const g = createGenerator('base');
  assert.notEqual(g.as('customer-42').cpf(), g.as('customer-43').cpf());
});