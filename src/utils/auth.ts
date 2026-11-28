import type { AuthSession, UserAccount, UserRole } from '../types/auth';

const USERS_KEY = 'vn_family_tree_users_v1';
const SESSION_KEY = 'vn_family_tree_session_v1';

/**
 * Pure-JS fallback hash (used only when Web Crypto subtle is unavailable, e.g. non-localhost HTTP).
 */
function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const payload = `${salt}::${password}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(payload);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return fallbackHash(payload);
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export async function ensureSeedUsers(): Promise<UserAccount[]> {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fall through to seed default accounts
  }

  const adminSalt = 'nd_admin_seed_v1';
  const memberSalt = 'nd_member_seed_v1';
  const seeded: UserAccount[] = [
    {
      id: 'U_ADMIN_1',
      username: 'admin',
      fullName: 'Quản trị viên Gia Tộc',
      role: 'admin',
      salt: adminSalt,
      passwordHash: await hashPassword('admin123', adminSalt),
      createdAt: new Date().toISOString(),
    },
    {
      id: 'U_MEMBER_1',
      username: 'thanhvien',
      fullName: 'Thành viên Dòng họ',
      role: 'member',
      salt: memberSalt,
      passwordHash: await hashPassword('123456', memberSalt),
      createdAt: new Date().toISOString(),
    },
  ];
  saveUsers(seeded);
  return seeded;
}

export function loadUsersSync(): UserAccount[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveUsers(users: UserAccount[]): void {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // ignore
  }
}

export function loadSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed && parsed.userId && parsed.username && parsed.role) {
      // Sync role from authoritative users store in case admin updated it
      const users = loadUsersSync();
      const matched = users.find((u) => u.id === parsed.userId);
      if (!matched) return null;
      return {
        ...parsed,
        fullName: matched.fullName,
        role: matched.role,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore
  }
}

export async function loginUser(
  usernameInput: string,
  password: string
): Promise<AuthSession> {
  const users = await ensureSeedUsers();
  const normalized = usernameInput.trim().toLowerCase();
  const user = users.find((u) => u.username.toLowerCase() === normalized);
  if (!user) {
    throw new Error('Tên đăng nhập không tồn tại.');
  }
  const hashed = await hashPassword(password, user.salt);
  if (hashed !== user.passwordHash) {
    throw new Error('Mật khẩu không chính xác.');
  }
  const session: AuthSession = {
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    loggedInAt: new Date().toISOString(),
  };
  saveSession(session);
  return session;
}

/**
 * Self-registration always assigns 'member' (read-only) role.
 * Only an existing admin can elevate a user's role to 'admin'.
 */
export async function registerUser(params: {
  username: string;
  fullName: string;
  password: string;
}): Promise<AuthSession> {
  const users = await ensureSeedUsers();
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanFullName = params.fullName.trim();

  if (!/^[a-z0-9_.-]{3,30}$/i.test(cleanUsername)) {
    throw new Error(
      'Tên đăng nhập gồm 3–30 ký tự chữ, số hoặc dấu gạch dưới/chấm (không dấu cách).'
    );
  }
  if (!cleanFullName) {
    throw new Error('Vui lòng nhập họ và tên.');
  }
  if (params.password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error('Tên đăng nhập này đã được sử dụng.');
  }

  const salt = generateSalt();
  const newUser: UserAccount = {
    id: `U_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    username: cleanUsername,
    fullName: cleanFullName,
    role: 'member',
    salt,
    passwordHash: await hashPassword(params.password, salt),
    createdAt: new Date().toISOString(),
  };

  const nextUsers = [...users, newUser];
  saveUsers(nextUsers);

  const session: AuthSession = {
    userId: newUser.id,
    username: newUser.username,
    fullName: newUser.fullName,
    role: newUser.role,
    loggedInAt: new Date().toISOString(),
  };
  saveSession(session);
  return session;
}

export async function adminCreateUser(
  actingSession: AuthSession | null,
  params: { username: string; fullName: string; password: string; role: UserRole }
): Promise<UserAccount[]> {
  if (!actingSession || actingSession.role !== 'admin') {
    throw new Error('Chỉ Admin mới có quyền tạo tài khoản với phân quyền.');
  }
  const users = await ensureSeedUsers();
  const cleanUsername = params.username.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,30}$/i.test(cleanUsername)) {
    throw new Error('Tên đăng nhập gồm 3–30 ký tự không dấu cách.');
  }
  if (!params.fullName.trim()) {
    throw new Error('Vui lòng nhập họ và tên.');
  }
  if (params.password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error('Tên đăng nhập đã tồn tại.');
  }

  const salt = generateSalt();
  const created: UserAccount = {
    id: `U_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    username: cleanUsername,
    fullName: params.fullName.trim(),
    role: params.role,
    salt,
    passwordHash: await hashPassword(params.password, salt),
    createdAt: new Date().toISOString(),
  };
  const next = [...users, created];
  saveUsers(next);
  return next;
}

export async function adminUpdateUserRole(
  actingSession: AuthSession | null,
  targetUserId: string,
  newRole: UserRole
): Promise<UserAccount[]> {
  if (!actingSession || actingSession.role !== 'admin') {
    throw new Error('Chỉ Admin mới có quyền thay đổi phân quyền.');
  }
  const users = await ensureSeedUsers();
  const target = users.find((u) => u.id === targetUserId);
  if (!target) {
    throw new Error('Không tìm thấy tài khoản.');
  }
  if (target.role === 'admin' && newRole !== 'admin') {
    const adminCount = users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      throw new Error('Phải giữ lại ít nhất 1 tài khoản Admin trong hệ thống.');
    }
  }
  const next = users.map((u) =>
    u.id === targetUserId ? { ...u, role: newRole } : u
  );
  saveUsers(next);
  return next;
}

export async function adminDeleteUser(
  actingSession: AuthSession | null,
  targetUserId: string
): Promise<UserAccount[]> {
  if (!actingSession || actingSession.role !== 'admin') {
    throw new Error('Chỉ Admin mới có quyền xóa tài khoản.');
  }
  if (actingSession.userId === targetUserId) {
    throw new Error('Không thể tự xóa tài khoản đang đăng nhập.');
  }
  const users = await ensureSeedUsers();
  const target = users.find((u) => u.id === targetUserId);
  if (target?.role === 'admin') {
    const adminCount = users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      throw new Error('Không thể xóa tài khoản Admin cuối cùng.');
    }
  }
  const next = users.filter((u) => u.id !== targetUserId);
  saveUsers(next);
  return next;
}

export async function changeOwnPassword(
  actingSession: AuthSession | null,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!actingSession) {
    throw new Error('Bạn chưa đăng nhập.');
  }
  if (newPassword.length < 6) {
    throw new Error('Mật khẩu mới phải có ít nhất 6 ký tự.');
  }
  const users = await ensureSeedUsers();
  const user = users.find((u) => u.id === actingSession.userId);
  if (!user) {
    throw new Error('Tài khoản không tồn tại.');
  }
  const curHash = await hashPassword(currentPassword, user.salt);
  if (curHash !== user.passwordHash) {
    throw new Error('Mật khẩu hiện tại không đúng.');
  }
  const newSalt = generateSalt();
  const newHash = await hashPassword(newPassword, newSalt);
  const next = users.map((u) =>
    u.id === user.id ? { ...u, salt: newSalt, passwordHash: newHash } : u
  );
  saveUsers(next);
}
