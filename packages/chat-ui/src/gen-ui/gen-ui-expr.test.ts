import { describe, expect, it } from 'vitest'
import {
  evaluateGenUiComputed,
  evaluateGenUiCondition,
  evaluateGenUiExpr,
  interpolateGenUiString,
  resolveGenUiValue,
} from './gen-ui-expr.js'

describe('gen-ui-expr safe local evaluator', () => {
  it('evaluates arithmetic, comparisons, ternary, and built-in functions', () => {
    const scope = { opts: ['eu', 'cache'], threshold: 400 }
    expect(evaluateGenUiExpr("450 - (has(opts, 'eu') ? 35 : 0) - (has(opts, 'cache') ? 15 : 0)", scope)).toBe(400)
    expect(evaluateGenUiExpr("count(opts) * 10 + round(1.256, 2)", scope)).toBe(21.26)
    expect(evaluateGenUiExpr("clamp(500, 100, threshold)", scope)).toBe(400)
    expect(evaluateGenUiExpr("sum(10, [20, 30])", scope)).toBe(60)
    expect(evaluateGenUiExpr("if(threshold >= 400, 'ok', 'warn')", scope)).toBe('ok')
  })

  it('computes chained computed expressions in order and interpolates templates', () => {
    const scope = evaluateGenUiComputed(
      {
        euGain: "has(opts, 'eu') ? 35 : 0",
        p95: '450 - euGain',
        alerting: 'p95 > threshold',
        savings: "has(opts, 'light') ? 2400 : 0",
      },
      { opts: ['eu'], threshold: 400 },
    )
    expect(scope.p95).toBe(415)
    expect(scope.alerting).toBe(true)
    expect(scope.savings).toBe(0)
    expect(interpolateGenUiString('P95={{p95}}ms，月省 ${{savings}}', scope)).toBe('P95=415ms，月省 $0')
    expect(resolveGenUiValue('{{p95}}', scope)).toBe(415)
    expect(evaluateGenUiCondition('alerting', scope)).toBe(true)
    expect(evaluateGenUiCondition('!alerting', scope)).toBe(false)
  })

  it('handles division by zero, prototype pollution attempts, and malformed expressions safely', () => {
    const scope = { a: 10, obj: { safe: 1 } }
    expect(evaluateGenUiExpr('a / 0', scope)).toBe(0)
    expect(evaluateGenUiExpr('a % 0', scope)).toBe(0)
    expect(evaluateGenUiExpr('__proto__', scope)).toBeUndefined()
    expect(evaluateGenUiExpr('obj.constructor', scope)).toBeUndefined()
    expect(evaluateGenUiExpr('1 + (2 *', scope)).toBeUndefined()
  })

  it('evaluates out-of-order computed dependencies, protects against cycles, allows self-shadowing, and supports >400 char expressions', () => {
    const outOfOrder = evaluateGenUiComputed(
      {
        total: 'subtotal + tax',
        tax: 'round(subtotal * 0.1, 2)',
        subtotal: 'qps * 2',
      },
      { qps: 50 },
    )
    expect(outOfOrder.subtotal).toBe(100)
    expect(outOfOrder.tax).toBe(10)
    expect(outOfOrder.total).toBe(110)

    const cyclic = evaluateGenUiComputed(
      {
        a: 'b + 1',
        b: 'a + 1',
        ok: 'qps * 3',
      },
      { qps: 50 },
    )
    expect(cyclic.ok).toBe(150)
    expect(cyclic.a).toBeUndefined()
    expect(cyclic.b).toBeUndefined()

    const shadowed = evaluateGenUiComputed({ count: 'count + 1' }, { count: 5 })
    expect(shadowed.count).toBe(6)

    const longExpr = Array.from({ length: 130 }, () => '1').join(' + ')
    expect(longExpr.length).toBeGreaterThan(400)
    const longScope = evaluateGenUiComputed({ total: longExpr }, {})
    expect(longScope.total).toBe(130)
  })

  it('decodes newline, carriage-return, and tab escapes inside string literals', () => {
    expect(evaluateGenUiExpr('"line1\\nline2\\tcol"', {})).toBe('line1\nline2\tcol')
    expect(evaluateGenUiExpr("if(true, 'a\\nb\\rc', 'x')", {})).toBe('a\nb\rc')
    const scope = evaluateGenUiComputed({ msg: "ok ? '**结论**\\n\\n1. ***Book***' : ''" }, { ok: true })
    expect(scope.msg).toBe('**结论**\n\n1. ***Book***')
  })
})
