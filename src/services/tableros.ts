import { apiFetch } from './apiFetch'

export async function getTableros() {
  const res = await apiFetch(`/tableros`)
  if (!res.ok) throw new Error('Error al traer los tableros')
  return res.json()
}

export async function getTablero(id: number) {
  const res = await apiFetch(`/tableros/${id}`)
  if (!res.ok) throw new Error('Error al traer el tablero')
  return res.json()
}

export async function createTablero(data: any) {
  const res = await apiFetch(`/tableros`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  if (!res.ok) throw new Error('Error al crear el tablero')
  return res.json()
}

export async function updateTablero(id: number, data: any) {
  const res = await apiFetch(`/tableros/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  if (!res.ok) throw new Error('Error al actualizar el tablero')
  return res.json()
}

export async function duplicarTablero(id: number) {
  const res = await apiFetch(`/tableros/duplicar/${id}`, { method: 'POST' })
  if (!res.ok) throw new Error('Error al duplicar el tablero')
  return res.json()
}

export async function deleteTablero(id: number) {
  const res = await apiFetch(`/tableros/${id}`, {
    method: 'DELETE',
  })
  if (!res.ok) throw new Error('Error al eliminar el tablero')
  return res.json()
}
// Deshace un borrado (el back hace borrado lógico: ver Back/src/lib/borradoLogico.ts).
export async function restaurarTablero(id: number) {
  const res = await apiFetch(`/tableros/${id}/restaurar`, { method: 'POST' })
  if (!res.ok) throw new Error('No se pudo restaurar')
  return res.json()
}

// Importa cargas desde el Excel (/importador → Cargas). El back guarda antes un
// checkpoint automático y aplica todo en una transacción.
export async function importarCargas(tableroId: number, filas: unknown[], eliminarFaltantes: boolean) {
  const res = await apiFetch(`/tableros/${tableroId}/importar-cargas`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filas, eliminarFaltantes }),
  })
  if (!res.ok) {
    const error = await res.json().catch(() => null)
    throw new Error(error?.error ?? 'No se pudo importar')
  }
  return res.json() as Promise<{ creados: number; actualizados: number; borrados: number }>
}
