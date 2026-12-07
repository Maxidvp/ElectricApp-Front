import { describe, expect, it } from 'vitest'
import { campoDeHeader, normalizarCelda, leerFilas, previsualizar, type CircuitoActual } from './importarCargas'

describe('encabezados', () => {
  it('reconoce los de la plantilla y sus variantes', () => {
    expect(campoDeHeader('P unit. (W)')).toBe('potencia_unitaria')
    expect(campoDeHeader('p inst (kw)')).toBe('potencia')
    expect(campoDeHeader('Método de instalación')).toBe('metodo_instalacion')
    expect(campoDeHeader('TAG')).toBe('circuito')
    expect(campoDeHeader('Otra cosa')).toBeNull()
  })
})

describe('normalizarCelda', () => {
  it('fases: alias L1/L2/L3 y A/B/C, orden indistinto', () => {
    expect(normalizarCelda('fase', 'L2')).toEqual({ valor: 'S' })
    expect(normalizarCelda('fase', 'L1-L3')).toEqual({ valor: 'TR' })   // R+T = TR
    expect(normalizarCelda('fase', 'cb')).toEqual({ valor: 'ST' })
    expect(normalizarCelda('fase', 'RR')).toHaveProperty('error')
  })
  it('potencia en hp → kW (1 hp = 0,7457 kW), coma decimal', () => {
    expect(normalizarCelda('potencia', '2 hp')).toEqual({ valor: 1.4914 })
    expect(normalizarCelda('FP', '0,85')).toEqual({ valor: 0.85 })
    expect(normalizarCelda('factor_simultaneidad', 1.5)).toHaveProperty('error')
  })
  it('tensión y método aceptan la etiqueta', () => {
    expect(normalizarCelda('tipo_tension', 'Trifásica')).toEqual({ valor: 'tri' })
    expect(normalizarCelda('metodo_instalacion', 'conduit embutido')).toEqual({ valor: 'conduit_emb' })
  })
  it('celda vacía = sin dato', () => {
    expect(normalizarCelda('descripcion', '  ')).toBeNull()
  })
})

describe('leerFilas', () => {
  it('saltea filas vacías, informa repetidos y columnas desconocidas', () => {
    const r = leerFilas(['Circuito', 'Tipo', 'Notas'], [
      { numero: 2, celdas: ['C1', 'iug', 'x'] },
      { numero: 3, celdas: [null, null, null] },
      { numero: 4, celdas: ['c1', 'TUG'] },
      { numero: 5, celdas: ['C2', 'NADA'] },
    ])
    expect(r.filas).toEqual([{ fila: { circuito: 'C1', tipo: 'IUG' }, filaExcel: 2 }])
    expect(r.errores).toEqual([
      'Fila 4: el circuito "c1" está repetido (fila 2)',
      expect.stringContaining('Fila 5: tipo "NADA" no es válido'),
    ])
    expect(r.ignoradas).toEqual(['Notas'])
  })
})

describe('previsualizar', () => {
  const actuales: CircuitoActual[] = [
    { id: 1, circuito: 'C1', es_acometida: false, tablero_destino_id: null, potencia: 1, tipo: 'IUG' },
    { id: 2, circuito: 'C2', es_acometida: false, tablero_destino_id: null, potencia: null },
    { id: 3, circuito: 'R1_C2', role: 'retorno', es_acometida: false, tablero_destino_id: null },
    { id: 4, circuito: 'AL', es_acometida: false, tablero_destino_id: 7, tipo: 'ALIMENTADOR' },
    { id: 5, circuito: 'ACO', es_acometida: true, tablero_destino_id: null, tipo: 'ACOMETIDA' },
    { id: 6, circuito: 'C3', es_acometida: false, tablero_destino_id: null },
  ]
  it('separa agregar / cambiar / sin cambios / eliminar / conservar', () => {
    const p = previsualizar(actuales, [
      { fila: { circuito: 'c1', potencia: 1, tipo: 'IUG' }, filaExcel: 2 },        // solo cambia el tag (mayúsculas)
      { fila: { circuito: 'C2', cantidad_puntos: 8, potencia_unitaria: 60 }, filaExcel: 3 },
      { fila: { circuito: 'N1', potencia: 3 }, filaExcel: 4 },
    ], true)
    expect(p.agregar.map(a => a.fila.circuito)).toEqual(['N1'])
    expect(p.cambiar.map(c => [c.actual.id, c.cambios.map(x => x.campo)])).toEqual([
      [1, ['circuito']],
      // C2 tenía P inst. vacía: 8 × 60 W = 480 W = 0,48 kW
      [2, ['cantidad_puntos', 'potencia_unitaria', 'potencia']],
    ])
    expect(p.cambiar[1].cambios[2]).toEqual({ campo: 'potencia', antes: null, despues: 0.48 })
    // El retorno R1_C2 va con su padre; AL (vinculado) y ACO se conservan.
    expect(p.eliminar.map(c => c.id)).toEqual([6])
    expect(p.conservar.map(c => c.id)).toEqual([4, 5])
  })
  it('una fila igual a lo cargado no es un cambio, y sin eliminar todo se conserva', () => {
    const p = previsualizar(actuales, [{ fila: { circuito: 'C1', potencia: 1 }, filaExcel: 2 }], false)
    expect(p.sinCambios).toHaveLength(1)
    expect(p.eliminar).toEqual([])
    expect(p.conservar.map(c => c.id)).toEqual([2, 4, 5, 6])
  })
})
