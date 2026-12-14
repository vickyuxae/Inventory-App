import {
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  Material,
  StockTransaction,
  UnitOfMeasurement,
} from '../types/inventory';
import {
  generateNextCraftsmanId,
  generateNextCraftsmanMaterialLogId,
  generateNextCraftsmanProjectId,
  generateNextProjectCode,
} from './storage';

function normalizeKey(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function looksLikeJobCode(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 24 || /\s{2,}/.test(trimmed)) return false;
  // Matches codes like JOB-408, WO-12, PRJ_01, #402, B-12, 2026-01
  if (/^[#a-zA-Z0-9][a-zA-Z0-9/_#-]{1,23}$/.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }
  return false;
}

export function extractCraftsmanNameFromUsageTx(tx: StockTransaction): string {
  const cp = (tx.counterparty || '').trim();
  if (cp && cp.toLowerCase() !== 'system' && cp.toLowerCase() !== 'workshop') {
    return cp.slice(0, 120);
  }
  const pb = (tx.performedBy || '').trim();
  if (pb && pb.toLowerCase() !== 'system') {
    return pb.slice(0, 120);
  }
  return '';
}

export function parseProjectDescriptorFromUsageTx(tx: StockTransaction): {
  parsedCode: string;
  parsedTitle: string;
} {
  const ref = (tx.reference || '').trim();
  const explicitProject = (tx.projectName || '').trim();
  const dept = (tx.reasonOrDepartment || '').trim();

  let splitCode = '';
  let splitTitle = '';

  if (ref) {
    const middleDotSplit = ref.split(/\s*[·—|]\s*/);
    if (middleDotSplit.length >= 2) {
      const left = middleDotSplit[0].trim();
      const right = middleDotSplit.slice(1).join(' · ').trim();
      if (looksLikeJobCode(left) || left.length <= 20) {
        splitCode = left;
        splitTitle = right;
      } else {
        splitTitle = ref;
      }
    } else if (ref.includes(' - ')) {
      const dashIdx = ref.indexOf(' - ');
      const left = ref.slice(0, dashIdx).trim();
      const right = ref.slice(dashIdx + 3).trim();
      if (looksLikeJobCode(left)) {
        splitCode = left;
        splitTitle = right;
      } else {
        splitTitle = ref;
      }
    } else if (looksLikeJobCode(ref)) {
      splitCode = ref;
    } else {
      splitTitle = ref;
    }
  }

  const parsedCode = splitCode.slice(0, 64);
  const parsedTitle = (
    explicitProject ||
    splitTitle ||
    (parsedCode && dept ? `${parsedCode} · ${dept}` : '') ||
    parsedCode ||
    dept ||
    'Workshop Job'
  ).slice(0, 200);

  return { parsedCode, parsedTitle };
}

export interface DerivedUsageSyncBatch {
  newCraftsmen: Craftsman[];
  newProjects: CraftsmanProject[];
  newLogs: CraftsmanMaterialLog[];
  processedTxIds: string[];
}

export function deriveCraftsmenFromUsageTransactions(params: {
  transactions: StockTransaction[];
  materials: Material[];
  units: UnitOfMeasurement[];
  existingCraftsmen: Craftsman[];
  existingProjects: CraftsmanProject[];
  existingLogs: CraftsmanMaterialLog[];
  skipTxIds?: Set<string>;
}): DerivedUsageSyncBatch {
  const {
    transactions,
    materials,
    units,
    existingCraftsmen,
    existingProjects,
    existingLogs,
    skipTxIds,
  } = params;

  const materialMap = new Map(materials.map((m) => [m.id, m]));
  const unitMap = new Map(units.map((u) => [u.id, u]));

  const workingCraftsmen = [...existingCraftsmen];
  const workingProjects = [...existingProjects];
  const workingLogs = [...existingLogs];

  const linkedTxIdSet = new Set(
    existingLogs
      .map((l) => l.linkedTransactionId)
      .filter((id): id is string => Boolean(id))
  );

  const craftsmanByName = new Map<string, Craftsman>();
  for (const c of workingCraftsmen) {
    const key = normalizeKey(c.name);
    if (key && !craftsmanByName.has(key)) {
      craftsmanByName.set(key, c);
    }
  }

  const findProjectForCraftsman = (
    craftsmanId: string,
    parsedCode: string,
    parsedTitle: string
  ): CraftsmanProject | undefined => {
    const codeKey = normalizeKey(parsedCode);
    const titleKey = normalizeKey(parsedTitle);
    return workingProjects.find((p) => {
      if (p.craftsmanId !== craftsmanId) return false;
      if (codeKey && normalizeKey(p.projectCode) === codeKey) return true;
      if (titleKey && normalizeKey(p.title) === titleKey) return true;
      return false;
    });
  };

  const newCraftsmen: Craftsman[] = [];
  const newProjects: CraftsmanProject[] = [];
  const newLogs: CraftsmanMaterialLog[] = [];
  const processedTxIds: string[] = [];

  // Process oldest-first so generated IDs and project startDates stay chronological
  const usageTxs = transactions
    .filter((t) => t.type === 'usage' && t.quantity > 0)
    .sort(
      (a, b) =>
        a.transactionDate.localeCompare(b.transactionDate) ||
        a.createdAt.localeCompare(b.createdAt)
    );

  const nowIso = new Date().toISOString();

  for (const tx of usageTxs) {
    if (linkedTxIdSet.has(tx.id)) continue;
    if (skipTxIds?.has(tx.id)) continue;

    const craftsmanName = extractCraftsmanNameFromUsageTx(tx);
    if (!craftsmanName) continue;

    const txDate = (tx.transactionDate || tx.createdAt.slice(0, 10) || nowIso.slice(0, 10)).slice(
      0,
      32
    );

    // 1. Find or create Craftsman
    const cKey = normalizeKey(craftsmanName);
    let craftsman = craftsmanByName.get(cKey);
    if (!craftsman) {
      const specialty = (tx.reasonOrDepartment || 'Carpenter').trim().slice(0, 120);
      craftsman = {
        id: generateNextCraftsmanId(workingCraftsmen),
        name: craftsmanName,
        specialty,
        phone: '',
        dailyRate: 0,
        notes: 'Added automatically from Daily Material Usage',
        status: 'Active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      workingCraftsmen.push(craftsman);
      craftsmanByName.set(cKey, craftsman);
      newCraftsmen.push(craftsman);
    }

    // 2. Find or create Work / Project for this Craftsman
    const { parsedCode, parsedTitle } = parseProjectDescriptorFromUsageTx(tx);
    let project = findProjectForCraftsman(craftsman.id, parsedCode, parsedTitle);
    if (!project) {
      const projectCode = (parsedCode || generateNextProjectCode(workingProjects))
        .toUpperCase()
        .slice(0, 64);
      project = {
        id: generateNextCraftsmanProjectId(workingProjects),
        craftsmanId: craftsman.id,
        projectCode,
        title: parsedTitle,
        clientName: '',
        description: tx.reasonOrDepartment
          ? `Department: ${tx.reasonOrDepartment}`.slice(0, 2000)
          : '',
        startDate: txDate,
        targetDate: '',
        completedDate: '',
        status: 'In Progress',
        notes: 'Added automatically from Daily Material Usage',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      workingProjects.push(project);
      newProjects.push(project);
    }

    // 3. Create Date-Wise Material Log linked to this Daily Usage transaction
    const mat = materialMap.get(tx.materialId);
    const unit = mat ? unitMap.get(mat.unitId) : null;

    const rawQty =
      tx.issuedQuantity !== undefined && tx.issuedQuantity > 0
        ? Math.round(tx.issuedQuantity * 10000) / 10000
        : Math.round(tx.quantity * 10000) / 10000;
    const returnedQty = Math.max(0, Math.round((Number(tx.returnedQuantity) || 0) * 10000) / 10000);
    const unitCost = Math.max(
      0,
      Math.round((Number(tx.unitCost) || mat?.purchasePrice || 0) * 100) / 100
    );
    const netQty = Math.max(0, rawQty - returnedQty);
    const totalCost = Math.round(netQty * unitCost * 100) / 100;

    const log: CraftsmanMaterialLog = {
      id: generateNextCraftsmanMaterialLogId(workingLogs),
      craftsmanId: craftsman.id,
      projectId: project.id,
      materialId: tx.materialId,
      materialCodeSnapshot: (mat?.materialCode ?? '').slice(0, 64),
      materialNameSnapshot: (mat?.materialName ?? tx.materialId).slice(0, 200),
      unitCodeSnapshot: (unit?.code ?? '').slice(0, 32),
      takenDate: txDate,
      quantity: rawQty,
      returnedQuantity: returnedQty,
      unitCost,
      totalCost,
      deductedFromStock: true,
      linkedTransactionId: tx.id,
      notes: (tx.notes || '').trim().slice(0, 2000),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    workingLogs.push(log);
    newLogs.push(log);
    linkedTxIdSet.add(tx.id);
    processedTxIds.push(tx.id);
  }

  return {
    newCraftsmen,
    newProjects,
    newLogs,
    processedTxIds,
  };
}
