/**
 * 零 `eval` / 零 `new Function` 的安全声明式表达式求值引擎，
 * 供 `GenUiCard` 在客户端 0ms 实时联动计算衍生指标、图表数据与条件显隐。
 */

const MAX_TOKENS = 512
const MAX_DEPTH = 24
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'punct'; value: string }

function tokenize(expr: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  const n = expr.length
  while (i < n) {
    if (tokens.length >= MAX_TOKENS) {
      throw new Error('Expression exceeds token limit')
    }
    const ch = expr[i]!
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if (ch >= '0' && ch <= '9') {
      let j = i
      let hasDot = false
      while (j < n) {
        const c = expr[j]!
        if (c >= '0' && c <= '9') {
          j += 1
        } else if (c === '.' && !hasDot && j + 1 < n && expr[j + 1]! >= '0' && expr[j + 1]! <= '9') {
          hasDot = true
          j += 1
        } else {
          break
        }
      }
      tokens.push({ kind: 'num', value: Number(expr.slice(i, j)) })
      i = j
      continue
    }
    if (ch === '"' || ch === "'") {
      const quote = ch
      let out = ''
      i += 1
      let closed = false
      while (i < n) {
        const c = expr[i]!
        if (c === '\\' && i + 1 < n) {
          const esc = expr[i + 1]!
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc
          i += 2
          continue
        }
        if (c === quote) {
          i += 1
          closed = true
          break
        }
        out += c
        i += 1
      }
      if (!closed) throw new Error('Unterminated string literal')
      tokens.push({ kind: 'str', value: out })
      continue
    }
    const two = expr.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ kind: 'op', value: two })
      i += 2
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '!') {
      tokens.push({ kind: 'op', value: ch })
      i += 1
      continue
    }
    if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === ',' || ch === '.' || ch === '?' || ch === ':') {
      tokens.push({ kind: 'punct', value: ch })
      i += 1
      continue
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$') {
      let j = i + 1
      while (j < n) {
        const c = expr[j]!
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$') {
          j += 1
        } else {
          break
        }
      }
      tokens.push({ kind: 'ident', value: expr.slice(i, j) })
      i = j
      continue
    }
    throw new Error(`Unexpected character: ${ch}`)
  }
  return tokens
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

function flattenNumericArgs(args: unknown[]): number[] {
  const out: number[] = []
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const item of arg) {
        const n = typeof item === 'number' ? item : Number(item)
        if (Number.isFinite(n)) out.push(n)
      }
    } else {
      const n = typeof arg === 'number' ? arg : Number(arg)
      if (Number.isFinite(n)) out.push(n)
    }
  }
  return out
}

function looseEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '') {
    const bn = Number(b)
    return Number.isFinite(bn) && a === bn
  }
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '') {
    const an = Number(a)
    return Number.isFinite(an) && an === b
  }
  return false
}

const BUILTINS: Record<string, (args: unknown[]) => unknown> = {
  has(args) {
    const [collection, item] = args
    if (Array.isArray(collection)) {
      return collection.includes(item) || collection.some((el) => looseEqual(el, item))
    }
    if (typeof collection === 'string') {
      return collection.includes(String(item ?? ''))
    }
    return false
  },
  includes(args) {
    return BUILTINS.has!(args)
  },
  count(args) {
    const target = args[0]
    if (Array.isArray(target) || typeof target === 'string') return target.length
    return 0
  },
  len(args) {
    return BUILTINS.count!(args)
  },
  sum(args) {
    return flattenNumericArgs(args).reduce((acc, n) => acc + n, 0)
  },
  min(args) {
    const nums = flattenNumericArgs(args)
    return nums.length > 0 ? Math.min(...nums) : 0
  },
  max(args) {
    const nums = flattenNumericArgs(args)
    return nums.length > 0 ? Math.max(...nums) : 0
  },
  clamp(args) {
    const v = toNum(args[0])
    const lo = toNum(args[1])
    const hi = toNum(args[2])
    return Math.min(hi, Math.max(lo, v))
  },
  round(args) {
    const v = toNum(args[0])
    const digits = Math.max(0, Math.min(6, Math.trunc(toNum(args[1] ?? 0))))
    const factor = 10 ** digits
    return Math.round(v * factor) / factor
  },
  floor(args) {
    return Math.floor(toNum(args[0]))
  },
  ceil(args) {
    return Math.ceil(toNum(args[0]))
  },
  abs(args) {
    return Math.abs(toNum(args[0]))
  },
  if(args) {
    return args[0] ? args[1] : args[2]
  },
  number(args) {
    return toNum(args[0])
  },
  str(args) {
    const v = args[0]
    if (v === null || v === undefined) return ''
    if (Array.isArray(v)) return v.join('、')
    return String(v)
  },
}

class ExprParser {
  private pos = 0

  constructor(
    private readonly tokens: Token[],
    private readonly scope: Record<string, unknown>,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private consume(): Token {
    return this.tokens[this.pos++]!
  }

  private matchOp(op: string): boolean {
    const t = this.peek()
    if (t && t.kind === 'op' && t.value === op) {
      this.pos += 1
      return true
    }
    return false
  }

  private matchPunct(p: string): boolean {
    const t = this.peek()
    if (t && t.kind === 'punct' && t.value === p) {
      this.pos += 1
      return true
    }
    return false
  }

  parse(depth = 0): unknown {
    if (depth > MAX_DEPTH) throw new Error('Max expression depth exceeded')
    const val = this.parseTernary(depth)
    if (depth === 0 && this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing tokens')
    }
    return val
  }

  private parseTernary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new Error('Max expression depth exceeded')
    const cond = this.parseOr(depth)
    if (!this.matchPunct('?')) return cond
    const truthy = this.parseTernary(depth + 1)
    if (!this.matchPunct(':')) throw new Error('Expected : in ternary')
    const falsy = this.parseTernary(depth + 1)
    return cond ? truthy : falsy
  }

  private parseOr(depth: number): unknown {
    let left = this.parseAnd(depth)
    while (this.matchOp('||')) {
      const right = this.parseAnd(depth)
      left = Boolean(left) || Boolean(right)
    }
    return left
  }

  private parseAnd(depth: number): unknown {
    let left = this.parseEquality(depth)
    while (this.matchOp('&&')) {
      const right = this.parseEquality(depth)
      left = Boolean(left) && Boolean(right)
    }
    return left
  }

  private parseEquality(depth: number): unknown {
    let left = this.parseRelational(depth)
    while (true) {
      if (this.matchOp('==')) {
        const right = this.parseRelational(depth)
        left = looseEqual(left, right)
      } else if (this.matchOp('!=')) {
        const right = this.parseRelational(depth)
        left = !looseEqual(left, right)
      } else {
        break
      }
    }
    return left
  }

  private parseRelational(depth: number): unknown {
    let left = this.parseAdditive(depth)
    while (true) {
      if (this.matchOp('<')) left = toNum(left) < toNum(this.parseAdditive(depth))
      else if (this.matchOp('<=')) left = toNum(left) <= toNum(this.parseAdditive(depth))
      else if (this.matchOp('>')) left = toNum(left) > toNum(this.parseAdditive(depth))
      else if (this.matchOp('>=')) left = toNum(left) >= toNum(this.parseAdditive(depth))
      else break
    }
    return left
  }

  private parseAdditive(depth: number): unknown {
    let left = this.parseMultiplicative(depth)
    while (true) {
      if (this.matchOp('+')) {
        const right = this.parseMultiplicative(depth)
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`
        } else {
          left = toNum(left) + toNum(right)
        }
      } else if (this.matchOp('-')) {
        left = toNum(left) - toNum(this.parseMultiplicative(depth))
      } else {
        break
      }
    }
    return left
  }

  private parseMultiplicative(depth: number): unknown {
    let left = this.parseUnary(depth)
    while (true) {
      if (this.matchOp('*')) {
        left = toNum(left) * toNum(this.parseUnary(depth))
      } else if (this.matchOp('/')) {
        const denom = toNum(this.parseUnary(depth))
        left = denom === 0 ? 0 : toNum(left) / denom
      } else if (this.matchOp('%')) {
        const denom = toNum(this.parseUnary(depth))
        left = denom === 0 ? 0 : toNum(left) % denom
      } else {
        break
      }
    }
    return left
  }

  private parseUnary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new Error('Max expression depth exceeded')
    if (this.matchOp('!')) return !this.parseUnary(depth + 1)
    if (this.matchOp('-')) return -toNum(this.parseUnary(depth + 1))
    if (this.matchOp('+')) return toNum(this.parseUnary(depth + 1))
    return this.parsePrimary(depth)
  }

  private parsePrimary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new Error('Max expression depth exceeded')
    const tok = this.peek()
    if (!tok) throw new Error('Unexpected end of expression')

    if (tok.kind === 'num' || tok.kind === 'str') {
      this.consume()
      return tok.value
    }

    if (this.matchPunct('[')) {
      const items: unknown[] = []
      if (!this.matchPunct(']')) {
        do {
          items.push(this.parseTernary(depth + 1))
        } while (this.matchPunct(','))
        if (!this.matchPunct(']')) throw new Error('Missing closing bracket')
      }
      return items
    }

    if (this.matchPunct('(')) {
      const inner = this.parseTernary(depth + 1)
      if (!this.matchPunct(')')) throw new Error('Missing closing parenthesis')
      return inner
    }

    if (tok.kind === 'ident') {
      this.consume()
      const name = tok.value
      if (name === 'true') return true
      if (name === 'false') return false
      if (name === 'null') return null

      // Function call
      if (this.matchPunct('(')) {
        const args: unknown[] = []
        if (!this.matchPunct(')')) {
          do {
            args.push(this.parseTernary(depth + 1))
          } while (this.matchPunct(','))
          if (!this.matchPunct(')')) throw new Error('Missing closing parenthesis in call')
        }
        const fn = Object.prototype.hasOwnProperty.call(BUILTINS, name) ? BUILTINS[name] : undefined
        return fn ? fn(args) : undefined
      }

      if (FORBIDDEN_KEYS.has(name)) return undefined
      let val: unknown = Object.prototype.hasOwnProperty.call(this.scope, name) ? this.scope[name] : undefined
      while (this.matchPunct('.')) {
        const propTok = this.peek()
        if (!propTok || propTok.kind !== 'ident') throw new Error('Expected property name after .')
        this.consume()
        if (FORBIDDEN_KEYS.has(propTok.value)) return undefined
        if (propTok.value === 'length' && (Array.isArray(val) || typeof val === 'string')) {
          val = val.length
        } else if (val && typeof val === 'object' && !Array.isArray(val) && Object.prototype.hasOwnProperty.call(val, propTok.value)) {
          val = (val as Record<string, unknown>)[propTok.value]
        } else {
          val = undefined
        }
      }
      return val
    }

    throw new Error(`Unexpected token: ${tok.value}`)
  }
}

export function evaluateGenUiExpr(expr: string, scope: Record<string, unknown>): unknown {
  const trimmed = expr.trim()
  if (!trimmed) return undefined
  try {
    const tokens = tokenize(trimmed)
    return new ExprParser(tokens, scope).parse(0)
  } catch {
    return undefined
  }
}

function extractComputedDeps(
  tokens: Token[],
  computedKeys: Set<string>,
  selfKey: string,
): string[] {
  const deps: string[] = []
  const seen = new Set<string>()
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!
    if (tok.kind !== 'ident') continue
    const name = tok.value
    if (name === selfKey || name === 'true' || name === 'false' || name === 'null') continue
    const prev = i > 0 ? tokens[i - 1] : undefined
    const next = i + 1 < tokens.length ? tokens[i + 1] : undefined
    if (prev?.kind === 'punct' && prev.value === '.') continue
    if (next?.kind === 'punct' && next.value === '(') continue
    if (computedKeys.has(name) && !seen.has(name)) {
      seen.add(name)
      deps.push(name)
    }
  }
  return deps
}

export function evaluateGenUiComputed(
  computed: Record<string, string> | undefined,
  state: Record<string, unknown>,
): Record<string, unknown> {
  if (!computed) return state
  const scope: Record<string, unknown> = { ...state }
  const entries = Object.entries(computed)
    .slice(0, 32)
    .filter(([key, expr]) => Boolean(key && !FORBIDDEN_KEYS.has(key) && typeof expr === 'string' && expr.trim()))
  if (entries.length === 0) return scope

  const computedKeys = new Set(entries.map(([key]) => key))
  const tokenMap = new Map<string, Token[]>()
  const depsMap = new Map<string, string[]>()

  for (const [key, expr] of entries) {
    try {
      const tokens = tokenize(expr.trim())
      tokenMap.set(key, tokens)
      depsMap.set(key, extractComputedDeps(tokens, computedKeys, key))
    } catch {
      // Skip malformed expression without poisoning sibling keys
    }
  }

  const visitState = new Map<string, 0 | 1 | 2>()
  const cycleKeys = new Set<string>()
  const ordered: string[] = []

  const visit = (key: string): void => {
    const st = visitState.get(key) ?? 0
    if (st === 2) return
    if (st === 1) {
      cycleKeys.add(key)
      return
    }
    visitState.set(key, 1)
    for (const dep of depsMap.get(key) ?? []) {
      const depState = visitState.get(dep) ?? 0
      if (depState === 1) {
        cycleKeys.add(dep)
        cycleKeys.add(key)
        continue
      }
      visit(dep)
      if (cycleKeys.has(dep)) cycleKeys.add(key)
    }
    visitState.set(key, 2)
    if (!cycleKeys.has(key)) ordered.push(key)
  }

  for (const [key] of entries) {
    if (tokenMap.has(key)) visit(key)
  }

  for (const key of ordered) {
    const tokens = tokenMap.get(key)
    if (!tokens) continue
    try {
      const val = new ExprParser(tokens, scope).parse(0)
      if (typeof val === 'number') {
        if (Number.isFinite(val)) scope[key] = val
      } else if (
        typeof val === 'string' ||
        typeof val === 'boolean' ||
        val === null ||
        Array.isArray(val)
      ) {
        scope[key] = val
      }
    } catch {
      // Runtime parse failure skips only this key
    }
  }
  return scope
}

function formatExprResult(val: unknown): string {
  if (val === null || val === undefined) return ''
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '0'
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '')
  }
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (Array.isArray(val)) return val.join('、')
  return String(val)
}

export function interpolateGenUiString(template: string, scope: Record<string, unknown>): string {
  if (!template.includes('{{')) return template
  return template.replace(/\{\{([^{}]+)\}\}/g, (_match, expr: string) => {
    const val = evaluateGenUiExpr(expr, scope)
    return formatExprResult(val)
  })
}

const PURE_MUSTACHE_RE = /^\{\{([^{}]+)\}\}$/

export function resolveGenUiValue(raw: unknown, scope: Record<string, unknown>): unknown {
  if (typeof raw !== 'string' || !raw.includes('{{')) return raw
  const trimmed = raw.trim()
  const pure = PURE_MUSTACHE_RE.exec(trimmed)
  if (pure && pure[1]) {
    return evaluateGenUiExpr(pure[1], scope)
  }
  return interpolateGenUiString(raw, scope)
}

export function evaluateGenUiCondition(expr: unknown, scope: Record<string, unknown>): boolean {
  if (typeof expr !== 'string') return true
  const trimmed = expr.trim()
  if (!trimmed) return true
  const pure = PURE_MUSTACHE_RE.exec(trimmed)
  const rawExpr = pure && pure[1] ? pure[1] : trimmed
  return Boolean(evaluateGenUiExpr(rawExpr, scope))
}
