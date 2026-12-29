import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DashboardConfig, NRFlow, NRNode } from '../types/nodered';

export type UserRole = 'admin' | 'editor' | 'viewer';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'rhosseinr.h@gmail.com';

export interface WorkspaceUser {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  email?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدیر (Admin)',
  editor: 'ویرایشگر (Editor)',
  viewer: 'بیننده (Viewer)',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'دسترسی کامل به ویرایش، دیپلوی، حذف تمام جریان‌ها و مدیریت سطح دسترسی کاربران',
  editor: 'امکان ساخت، ویرایش، دیپلوی و حذف جریان‌های خود در فضای کاری',
  viewer: 'مشاهده و اجرای شبیه‌سازی‌شده جریان‌ها و داشبورد بدون امکان ذخیره تغییرات',
};

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `id-${Date.now().toString(36)}`;
}

// Firestore does not allow nested arrays (string[][]), so we store wires as a native map: { "0": ["n2"] }
function serializeNodesForFirestore(nodes: NRNode[]): Array<Record<string, unknown>> {
  return nodes.slice(0, 100).map((n) => {
    const wiresMap: Record<string, string[]> = {};
    (n.wires ?? []).forEach((targets, idx) => {
      wiresMap[String(idx)] = targets.map(String);
    });
    const clean: Record<string, unknown> = {
      id: n.id,
      type: n.type,
      z: n.z,
      name: (n.name ?? '').slice(0, 120),
      x: Math.round(n.x),
      y: Math.round(n.y),
      wiresMap,
    };
    if (n.payload !== undefined) clean.payload = n.payload;
    if (n.payloadType !== undefined) clean.payloadType = n.payloadType;
    if (n.topic !== undefined) clean.topic = n.topic;
    if (n.repeatSec !== undefined) clean.repeatSec = n.repeatSec;
    if (n.mqttTopic !== undefined) clean.mqttTopic = n.mqttTopic;
    if (n.broker !== undefined) clean.broker = n.broker;
    if (n.func !== undefined) clean.func = n.func;
    if (n.setupFunc !== undefined) clean.setupFunc = String(n.setupFunc).slice(0, 8000);
    if (n.outputs !== undefined) clean.outputs = n.outputs;
    if (n.property !== undefined) clean.property = n.property;
    if (n.rules !== undefined) clean.rules = n.rules;
    if (n.changeRules !== undefined) clean.changeRules = n.changeRules;
    if (n.template !== undefined) clean.template = n.template;
    if (n.timeoutMs !== undefined) clean.timeoutMs = n.timeoutMs;
    if (n.complete !== undefined) clean.complete = n.complete;
    if (n.label !== undefined) clean.label = n.label;
    if (n.unit !== undefined) clean.unit = n.unit;
    if (n.min !== undefined) clean.min = n.min;
    if (n.max !== undefined) clean.max = n.max;
    if (n.group !== undefined) clean.group = n.group;
    if (n.onLabel !== undefined) clean.onLabel = n.onLabel;
    if (n.offLabel !== undefined) clean.offLabel = n.offLabel;
    if (n.maxPoints !== undefined) clean.maxPoints = n.maxPoints;
    if (n.chartColor !== undefined) clean.chartColor = n.chartColor;
    if (n.maxRows !== undefined) clean.maxRows = n.maxRows;
    if (n.noiseEnabled !== undefined) clean.noiseEnabled = Boolean(n.noiseEnabled);
    if (n.noiseStdDev !== undefined && Number.isFinite(n.noiseStdDev)) {
      clean.noiseStdDev = Math.max(0, Math.min(100, Number(n.noiseStdDev)));
    }
    if (n.noiseDistribution === 'uniform' || n.noiseDistribution === 'gaussian') {
      clean.noiseDistribution = n.noiseDistribution;
    }
    if (n.noiseFields !== undefined) clean.noiseFields = String(n.noiseFields).slice(0, 200);
    if (n.errorRatePct !== undefined && Number.isFinite(n.errorRatePct)) {
      clean.errorRatePct = Math.max(0, Math.min(100, Number(n.errorRatePct)));
    }
    if (
      n.errorMode === 'drop' ||
      n.errorMode === 'null' ||
      n.errorMode === 'spike' ||
      n.errorMode === 'corrupt'
    ) {
      clean.errorMode = n.errorMode;
    }
    return clean;
  });
}

function deserializeNodesFromFirestore(rawNodes: unknown): NRNode[] {
  if (!Array.isArray(rawNodes)) return [];
  return rawNodes.map((item) => {
    const rec = item as Record<string, unknown>;
    const wiresMap = (rec.wiresMap ?? {}) as Record<string, unknown>;
    const indices = Object.keys(wiresMap)
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n) && n >= 0);
    const maxIdx = indices.length > 0 ? Math.max(...indices) : 0;
    const wires: string[][] = Array.from({ length: maxIdx + 1 }, () => []);
    indices.forEach((idx) => {
      const val = wiresMap[String(idx)];
      wires[idx] = Array.isArray(val) ? val.map(String) : [];
    });

    const { wiresMap: _omit, ...rest } = rec;
    void _omit;
    return {
      ...(rest as unknown as NRNode),
      wires,
    };
  });
}

export async function ensureUserProfile(user: User): Promise<WorkspaceUser> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const displayName = (user.displayName || user.email?.split('@')[0] || 'کاربر').slice(0, 100);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;
  const email = (user.email || '').slice(0, 200);
  const isBootstrap =
    user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let profile: WorkspaceUser;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const initialRole: UserRole = isBootstrap ? 'admin' : 'viewer';
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        role: initialRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;

      await setDoc(userRef, payload);

      if (isBootstrap) {
        const adminRef = doc(db, 'admins', user.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      profile = { uid: user.uid, displayName, photoURL, role: initialRole, email };
    } else {
      const data = snap.data() as Record<string, unknown>;
      const roleVal = (data.role === 'admin' || data.role === 'editor' || data.role === 'viewer'
        ? data.role
        : 'viewer') as UserRole;
      profile = {
        uid: user.uid,
        displayName: String(data.displayName || displayName),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : photoURL,
        role: isBootstrap ? 'admin' : roleVal,
        email,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Keep isolated PII email doc synchronized
  if (email.length >= 3) {
    try {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email,
          updatedAt: serverTimestamp(),
        });
      } else if (privSnap.data()?.email !== email) {
        await updateDoc(privateRef, {
          email,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }

  return profile;
}

export async function listAllUsersForAdmin(): Promise<WorkspaceUser[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const results: WorkspaceUser[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      let email: string | undefined;
      try {
        const privSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
        if (privSnap.exists()) {
          email = String(privSnap.data()?.email ?? '');
        }
      } catch {
        email = undefined;
      }
      results.push({
        uid: d.id,
        displayName: String(data.displayName || 'کاربر'),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
        role:
          data.role === 'admin' || data.role === 'editor' || data.role === 'viewer'
            ? data.role
            : 'viewer',
        email,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      });
    }
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRole(targetUid: string, newRole: UserRole): Promise<void> {
  const userPath = `users/${targetUid}`;
  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', targetUid);
    batch.update(userRef, {
      role: newRole,
      updatedAt: serverTimestamp(),
    });

    const adminRef = doc(db, 'admins', targetUid);
    if (newRole === 'admin') {
      batch.set(adminRef, {
        uid: targetUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export interface StoredFlow extends NRFlow {
  ownerId?: string;
  updatedBy?: string;
}

export async function loadFlowsFromFirestore(): Promise<StoredFlow[]> {
  const path = 'flows';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        label: String(data.label || 'جریان بدون نام'),
        description: String(data.description || ''),
        nodes: deserializeNodesFromFirestore(data.nodes),
        ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFlowToFirestore(flow: StoredFlow, actorUid: string): Promise<void> {
  const safeId = sanitizeId(flow.id);
  const flowPath = `flows/${safeId}`;
  const flowRef = doc(db, 'flows', safeId);

  try {
    const existingSnap = await getDoc(flowRef);
    const serializedNodes = serializeNodesForFirestore(flow.nodes);
    const label = (flow.label || 'جریان جدید').trim().slice(0, 120);
    const description = (flow.description || '').slice(0, 500);

    if (!existingSnap.exists()) {
      await setDoc(flowRef, {
        id: safeId,
        label,
        description,
        nodes: serializedNodes,
        ownerId: actorUid,
        updatedBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(flowRef, {
        label,
        description,
        nodes: serializedNodes,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, flowPath);
  }
}

export async function deleteFlowFromFirestore(flowId: string): Promise<void> {
  const safeId = sanitizeId(flowId);
  const flowPath = `flows/${safeId}`;
  try {
    await deleteDoc(doc(db, 'flows', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, flowPath);
  }
}

export const DASHBOARD_LIMITS = {
  TITLE_MAX: 120,
  DESCRIPTION_MAX: 500,
  CATEGORY_MAX: 80,
  WIDGET_IDS_MAX: 50,
  WIDGET_ID_MAX: 128,
} as const;

export const DASHBOARD_CATEGORIES = [
  'پایش محیط',
  'اینترنت اشیا',
  'فروش و گزارش',
  'اتوماسیون',
  'عمومی',
] as const;

function sanitizeWidgetIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of ids) {
    const trimmed = String(raw ?? '').trim().slice(0, DASHBOARD_LIMITS.WIDGET_ID_MAX);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
    if (clean.length >= DASHBOARD_LIMITS.WIDGET_IDS_MAX) break;
  }
  return clean;
}

export async function loadDashboardsFromFirestore(): Promise<DashboardConfig[]> {
  const path = 'dashboards';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawWidgetIds = Array.isArray(data.widgetIds) ? data.widgetIds.map(String) : [];
      return {
        id: d.id,
        title: String(data.title || 'داشبورد بدون نام'),
        description: String(data.description || ''),
        category: String(data.category || 'عمومی'),
        widgetIds: sanitizeWidgetIds(rawWidgetIds),
        isDefault: Boolean(data.isDefault),
        ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        isLocalStarter: false,
      };
    });
    return items.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDashboardToFirestore(
  dashboard: DashboardConfig,
  actorUid: string
): Promise<DashboardConfig> {
  const safeId = sanitizeId(dashboard.id);
  const path = `dashboards/${safeId}`;
  const dashRef = doc(db, 'dashboards', safeId);

  const title = (dashboard.title || 'داشبورد جدید').trim().slice(0, DASHBOARD_LIMITS.TITLE_MAX);
  const description = (dashboard.description || '').trim().slice(0, DASHBOARD_LIMITS.DESCRIPTION_MAX);
  const category = (dashboard.category || 'عمومی').trim().slice(0, DASHBOARD_LIMITS.CATEGORY_MAX) || 'عمومی';
  const widgetIds = sanitizeWidgetIds(dashboard.widgetIds);
  const isDefault = Boolean(dashboard.isDefault);

  try {
    const existingSnap = await getDoc(dashRef);
    if (!existingSnap.exists()) {
      await setDoc(dashRef, {
        id: safeId,
        title,
        description,
        category,
        widgetIds,
        isDefault,
        ownerId: actorUid,
        updatedBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        ...dashboard,
        id: safeId,
        title,
        description,
        category,
        widgetIds,
        isDefault,
        ownerId: actorUid,
        updatedBy: actorUid,
        isLocalStarter: false,
      };
    }

    await updateDoc(dashRef, {
      title,
      description,
      category,
      widgetIds,
      isDefault,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    return {
      ...dashboard,
      id: safeId,
      title,
      description,
      category,
      widgetIds,
      isDefault,
      updatedBy: actorUid,
      isLocalStarter: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setDefaultDashboardInFirestore(
  targetDashboard: DashboardConfig,
  allPersistedDashboards: DashboardConfig[],
  actorUid: string
): Promise<void> {
  const safeTargetId = sanitizeId(targetDashboard.id);
  const targetPath = `dashboards/${safeTargetId}`;
  try {
    const batch = writeBatch(db);
    for (const d of allPersistedDashboards) {
      if (d.isLocalStarter || d.id === safeTargetId || !d.isDefault) continue;
      batch.update(doc(db, 'dashboards', sanitizeId(d.id)), {
        isDefault: false,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }

    const targetRef = doc(db, 'dashboards', safeTargetId);
    if (targetDashboard.isLocalStarter) {
      batch.set(targetRef, {
        id: safeTargetId,
        title: (targetDashboard.title || 'داشبورد جدید').trim().slice(0, DASHBOARD_LIMITS.TITLE_MAX),
        description: (targetDashboard.description || '').trim().slice(0, DASHBOARD_LIMITS.DESCRIPTION_MAX),
        category: (targetDashboard.category || 'عمومی').trim().slice(0, DASHBOARD_LIMITS.CATEGORY_MAX) || 'عمومی',
        widgetIds: sanitizeWidgetIds(targetDashboard.widgetIds),
        isDefault: true,
        ownerId: actorUid,
        updatedBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(targetRef, {
        isDefault: true,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, targetPath);
  }
}

export async function deleteDashboardFromFirestore(dashboardId: string): Promise<void> {
  const safeId = sanitizeId(dashboardId);
  const path = `dashboards/${safeId}`;
  try {
    await deleteDoc(doc(db, 'dashboards', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
