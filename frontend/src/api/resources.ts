import api from './client';
import type { Paginated, Role, User } from '../types';

// Rows per page in the admin tables.
export const PAGE_SIZE = 25;
// The backend refuses a limit above 100.
const MAX_LIMIT = 100;

export function listUsers(trashed = false, page = 1) {
  return api
    .get<Paginated<User>>('/users', { params: { trashed, page, limit: PAGE_SIZE } })
    .then((res) => res.data);
}

// Self-service endpoints: the username cannot be changed here (the backend
// rejects unknown fields), only the display name and the email.
export function updateUser(id: string, data: { name?: string; email?: string }) {
  return api.patch<User>(`/users/${id}`, data).then((res) => res.data);
}

export function deleteUser(id: string) {
  return api.delete(`/users/${id}`);
}

// Admin endpoint: brings back a soft-deleted account.
export function restoreUser(id: string) {
  return api.post(`/admin/users/${id}/restore`);
}

export function listRoles(page = 1, limit = PAGE_SIZE) {
  return api
    .get<Paginated<Role>>('/roles', { params: { page, limit } })
    .then((res) => res.data);
}

// Every role, page by page: the role picker must offer all of them.
export async function listAllRoles(): Promise<Role[]> {
  const roles: Role[] = [];
  for (let page = 1; ; page++) {
    const res = await listRoles(page, MAX_LIMIT);
    roles.push(...res.data);
    if (res.data.length === 0 || roles.length >= res.total) return roles;
  }
}

export function createRole(data: { name: string; description?: string }) {
  return api.post<Role>('/roles', data).then((res) => res.data);
}

export function updateRole(id: string, data: { name?: string; description?: string }) {
  return api.patch<Role>(`/roles/${id}`, data).then((res) => res.data);
}

export function deleteRole(id: string) {
  return api.delete(`/roles/${id}`);
}

export function assignRole(userId: string, roleId: string) {
  return api.post<User>(`/users/${userId}/roles/${roleId}`);
}

export function removeRole(userId: string, roleId: string) {
  return api.delete<User>(`/users/${userId}/roles/${roleId}`);
}
