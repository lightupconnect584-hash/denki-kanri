"use client";

import { useEffect, useState, useRef } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter, useParams } from "next/navigation";

function renderWithLinks(text: string) {
  const parts = text.split(/(https?:\/\/[^\s　]+)/g);
  return parts.map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer"
        className="underline text-blue-400 hover:text-blue-300 break-all">
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}
import Link from "next/link";
import Header from "@/components/Header";
import StatusBadge from "@/components/StatusBadge";
import CollageEditor, { type CollagePhoto } from "@/components/CollageEditor";
import { matchesServiceArea } from "@/lib/serviceArea";

interface Photo {
  id: string;
  filename: string;
  originalName: string;
  category: string;
}

interface Inspection {
  id: string;
  result: string;
  workDate: string;
  workDates: string[];
  inspectorId: string;
  notes: string | null;
  originalNotes: string | null;
  editedAt: string | null;
  editedByName: string | null;
  polishedReport: string | null;
  createdAt: string;
  inspector: { name: string; companyName: string | null };
  photos: Photo[];
}

interface Quote {
  id: string;
  amount: number | null;
  notes: string | null;
  filename: string | null;
  status: string;
  createdAt: string;
  submittedBy: { name: string; companyName: string | null };
}

interface ProjectPhoto {
  id: string;
  filename: string;
  originalName: string;
}


interface Comment {
  id: string;
  content: string;
  createdAt: string;
  authorId: string;
  readAt: string | null;
  author: { name: string; companyName: string | null; role: string; avatarUrl: string | null; phone: string | null };
  reactions: { emoji: string; userId: string }[];
}

interface ActivityLog {
  id: string;
  action: string;
  detail: string | null;
  createdAt: string;
  user: { name: string; role: string } | null;
}

interface Project {
  id: string;
  title: string;
  location: string;
  autolock: { code: string; note: string | null; buildingName: string } | null;
  roomNumber: string | null;
  workType: string | null;
  contractorName: string | null;
  contractorPhone: string | null;
  smsAllowed: boolean;
  description: string | null;
  preferredContactAt: string | null;
  preferredVisitAt: string | null;
  moveInDate: string | null;
  receivedAt: string | null;
  parkingInfo: string | null;
  client: { id: string; name: string; color: string | null } | null;
  managerName: string | null;
  afterManagerName: string | null;
  sekisuiNumber: string | null;
  urgency: string;
  materialSupplied: boolean;
  amount: number | null;
  salesAmount: number | null;
  materialCost: number | null;
  memo: string | null;
  partnerMemo: string | null;
  contactRequired: boolean;
  contactTag: string | null;
  contactedAt: string | null;
  afterContactRequired: boolean;
  afterContactedAt: string | null;
  contactMethod: string | null;
  amountBreakdown: { date: string; amount: number }[] | null;
  salesBreakdown: { date: string; label?: string; amount: number }[] | null;
  visitDate: string | null;
  visitTime: string | null;
  onHold: boolean;
  holdReason: string | null;
  holdAt: string | null;
  holdByName: string | null;
  status: string;
  dueDate: string | null;
  assignedTo: { id: string; name: string; companyName: string | null; email: string; phone: string | null; color: string | null; avatarUrl: string | null } | null;
  subAssignees: { id: string; name: string; companyName: string | null; phone: string | null; color: string | null; avatarUrl: string | null; amount: number | null }[];
  createdBy: { name: string; avatarUrl: string | null; phone: string | null; thankYouEnabled: boolean; thankYouImageUrl: string | null };
  projectPhotos: ProjectPhoto[];
  inspections: Inspection[];
  quotes: Quote[];
  comments: Comment[];
  activityLogs: ActivityLog[];
  handoverNote: string | null;
  handoverAt: string | null;
  handoverFromName: string | null;
  expenses: { id: string; label: string; amount: number; createdAt: string; userId: string; user: { id: string; name: string } }[];
}

export default function ProjectDetailPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [updating, setUpdating] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [visitInput, setVisitInput] = useState("");
  const [visitTimeFrom, setVisitTimeFrom] = useState("");
  // 30分刻みの時刻候補（"9:00", "9:30", ...）
  const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${Math.floor(i / 2)}:${i % 2 === 0 ? "00" : "30"}`);
  const fmtTime = (from: string, to: string) => (from && to ? `${from}〜${to}` : from ? `${from}〜` : null);
  const [visitTimeTo, setVisitTimeTo] = useState("");
  const [savingVisit, setSavingVisit] = useState(false);
  const [holdPanelOpen, setHoldPanelOpen] = useState(false);
  const [holdCustom, setHoldCustom] = useState("");
  const [savingHold, setSavingHold] = useState(false);
  // 🔁 引き継ぎ（管理者のみ・情報/報告/経費ごと次の担当者へ回す）
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverToId, setHandoverToId] = useState("");
  const [handoverNoteInput, setHandoverNoteInput] = useState("");
  const [savingHandover, setSavingHandover] = useState(false);
  // 💰 経費記録
  const [expLabel, setExpLabel] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [savingExp, setSavingExp] = useState(false);
  const [memoInput, setMemoInput] = useState("");
  // PC右カラムの管理者情報カード（管理ページ相当のクイック編集）
  const [adm, setAdm] = useState({ sekisuiNumber: "", managerName: "", afterManagerName: "", salesAmount: "", materialCost: "" });
  const [admSaved, setAdmSaved] = useState(false);
  const [admOpen, setAdmOpen] = useState(false); // スマホでの折りたたみ（PCは常時展開）
  const saveAdm = async (fields: Record<string, unknown>) => {
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fields),
    }).catch(() => {});
    setAdmSaved(true);
    setTimeout(() => setAdmSaved(false), 1500);
  };
  const admNum = (v: string) => {
    const n = v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, "");
    return n ? Number(n) : null;
  };
  const [memoSaved, setMemoSaved] = useState(false);
  const [savingMemo, setSavingMemo] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [reactionPickerId, setReactionPickerId] = useState<string | null>(null);
  const REACTION_EMOJIS = ["👍", "✅", "😄", "🙏", "💪"];
  const [showLog, setShowLog] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [photoUploadError, setPhotoUploadError] = useState("");
  const [polishingId, setPolishingId] = useState<string | null>(null);
  const [editingPolishId, setEditingPolishId] = useState<string | null>(null);
  // 写真を整理（名前の一括編集・選択してダウンロード/ドラッグ）
  const [photoOrganizeId, setPhotoOrganizeId] = useState<string | null>(null);
  const [photoNames, setPhotoNames] = useState<Record<string, string>>({});
  const [photoSelected, setPhotoSelected] = useState<Record<string, boolean>>({});

  const photoDisplayName = (photo: { id: string; originalName: string }) =>
    photoNames[photo.id] !== undefined ? photoNames[photo.id] : photo.originalName;

  // 名前は入力欄を離れたら自動保存
  const autoSavePhotoName = async (ph: { id: string; originalName: string }) => {
    const name = photoNames[ph.id];
    if (name === undefined || !name.trim() || name.trim() === ph.originalName) return;
    await fetch(`/api/photos/${ph.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ originalName: name }),
    }).catch(() => {});
    // その場で保存完了（再取得すると写真が動いて見えるためしない。photoNamesの表示がそのまま有効）
  };

  // 選択した写真を1枚に合成（2枚=横並び、3〜4枚=2×2、5枚以上=3列グリッド）。名前入りキャプション付き
  const [combining, setCombining] = useState(false);
  // 🧩 まとめ編集画面を開く
  const [collagePhotos, setCollagePhotos] = useState<CollagePhoto[] | null>(null);
  const [collageInspId, setCollageInspId] = useState<string | null>(null);
  const openCollage = (inspectionId: string, photos: { id: string; originalName: string }[]) => {
    // まとめる前提の運用: 選択が2枚未満なら全写真を対象にする
    const selected = photos.filter((ph) => photoSelected[ph.id]);
    const targets = selected.length >= 2 ? selected : photos;
    if (targets.length < 2) return;
    setCollageInspId(inspectionId);
    setCollagePhotos(targets.map((ph) => ({
      id: ph.id,
      name: photoDisplayName(ph),
      url: `/api/photos/${ph.id}/file`,
    })));
  };

  // エディタで確定 → アップロードして報告に追加・元の写真を削除
  const confirmCollage = async (outBlob: Blob, includedCount: number) => {
    if (!collagePhotos || !collageInspId) return;
    const targets = collagePhotos;
    const removedNote = includedCount < targets.length ? `（うち🗑${targets.length - includedCount}枚はまとめず削除）` : "";
    if (!confirm(`${includedCount}枚を1枚にまとめて報告に保存し、元の${targets.length}枚は削除します。${removedNote}\nよろしいですか？（元に戻せません）`)) return;
    setCombining(true);
    try {
      const fname = `${project?.title || "写真"}.jpg`;
      const fd = new FormData();
      fd.append("file", new File([outBlob], fname, { type: "image/jpeg" }));
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      if (!up.ok) throw new Error("upload failed");
      const data = await up.json();
      const addRes = await fetch(`/api/inspections/${collageInspId}/photos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos: [{ filename: data.url, originalName: fname, category: "other" }], willRemove: targets.length }),
      });
      if (!addRes.ok) throw new Error("add failed");
      for (const ph of targets) {
        await fetch(`/api/photos/${ph.id}`, { method: "DELETE" }).catch(() => {});
      }
      setPhotoSelected({});
      setCollagePhotos(null);
      setCollageInspId(null);
      fetchProject(true);
    } catch {
      alert("写真の合成に失敗しました（元の写真はそのままです）");
    }
    setCombining(false);
  };

  // 完了報告に写真を後から追加（管理者。圧縮してアップロード→報告に紐付け）
  const [addingPhotos, setAddingPhotos] = useState(false);
  const addPhotosToInspection = async (inspectionId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith("image/"));
    e.target.value = "";
    if (files.length === 0) return;
    setAddingPhotos(true);
    try {
      const uploaded: { filename: string; originalName: string; category: string }[] = [];
      for (const file of files) {
        const compressed = await new Promise<File>((resolve) => {
          const img = new window.Image();
          const url = URL.createObjectURL(file);
          img.onload = () => {
            const MAX = 1600;
            let w = img.width, h = img.height;
            if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; }
            const canvas = document.createElement("canvas");
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) { resolve(file); return; }
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob((blob) => {
              URL.revokeObjectURL(url);
              resolve(blob ? new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }) : file);
            }, "image/jpeg", 0.8);
          };
          img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
          img.src = url;
        });
        const fd = new FormData();
        fd.append("file", compressed);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        if (up.ok) {
          const d = await up.json();
          uploaded.push({ filename: d.url, originalName: file.name, category: "other" });
        }
      }
      if (uploaded.length > 0) {
        const res = await fetch(`/api/inspections/${inspectionId}/photos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photos: uploaded }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => null);
          alert(d?.error || "写真の追加に失敗しました");
        }
        fetchProject(true);
      }
    } catch {
      alert("写真の追加に失敗しました");
    }
    setAddingPhotos(false);
  };

  // 写真の並び替え（整理パネル。≡ドラッグ or ↑↓）
  const reorderDragId = useRef<string | null>(null);
  const saveOrder = async (inspectionId: string, ids: string[]) => {
    await fetch(`/api/inspections/${inspectionId}/photos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photoIds: ids }),
    }).catch(() => {});
    fetchProject(true);
  };
  const reorderTo = (insp: { id: string; photos: { id: string }[] }, targetId: string) => {
    const dragId = reorderDragId.current;
    reorderDragId.current = null;
    if (!dragId || dragId === targetId) return;
    const ids = insp.photos.map((p) => p.id).filter((pid) => pid !== dragId);
    const idx = ids.indexOf(targetId);
    if (idx === -1) return;
    ids.splice(idx, 0, dragId);
    saveOrder(insp.id, ids);
  };
  const [reorderMode, setReorderMode] = useState(false);
  const [pickedPhotoId, setPickedPhotoId] = useState<string | null>(null);
  // タップで並び替え: 1回目で写真を選び、2回目でその位置へ移動
  const tapReorder = (insp: { id: string; photos: { id: string }[] }, photoId: string) => {
    if (!pickedPhotoId) { setPickedPhotoId(photoId); return; }
    if (pickedPhotoId === photoId) { setPickedPhotoId(null); return; }
    const ids = insp.photos.map((p) => p.id).filter((pid) => pid !== pickedPhotoId);
    const idx = ids.indexOf(photoId);
    ids.splice(idx, 0, pickedPhotoId);
    setPickedPhotoId(null);
    saveOrder(insp.id, ids);
  };

  // 選択した写真をまとめて削除（管理者）
  const [deletingPhotos, setDeletingPhotos] = useState(false);
  const deleteSelectedPhotos = async (photos: { id: string; originalName: string }[]) => {
    const targets = photos.filter((ph) => photoSelected[ph.id]);
    if (targets.length === 0) return;
    if (!confirm(`選択した${targets.length}枚の写真を報告から削除しますか？\n元に戻せません`)) return;
    setDeletingPhotos(true);
    for (const ph of targets) {
      await fetch(`/api/photos/${ph.id}`, { method: "DELETE" }).catch(() => {});
    }
    setPhotoSelected({});
    setDeletingPhotos(false);
    fetchProject(true);
  };

  const downloadSelected = (photos: { id: string; originalName: string }[]) => {
    const targets = photos.filter((ph) => photoSelected[ph.id]);
    targets.forEach((ph, i) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = `/api/photos/${ph.id}/file?name=${encodeURIComponent(photoDisplayName(ph))}`;
        a.download = photoDisplayName(ph);
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 600);
    });
  };
  const [polishText, setPolishText] = useState("");
  const [copiedPolishId, setCopiedPolishId] = useState<string | null>(null);
  const [polishWarnings, setPolishWarnings] = useState<Record<string, string[]>>({});

  // 完了報告をAIで積水向けに清書
  const generatePolish = async (inspectionId: string) => {
    setPolishingId(inspectionId);
    try {
      const res = await fetch(`/api/projects/${id}/polish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionId }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        alert(j.error || "清書に失敗しました");
        return;
      }
      const j = await res.json();
      setPolishWarnings((prev) => ({ ...prev, [inspectionId]: j.uncertainties || [] }));
      fetchProject();
    } finally {
      setPolishingId(null);
    }
  };

  const copyPolish = async (text: string, inspectionId: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPolishId(inspectionId);
      setTimeout(() => setCopiedPolishId(null), 1500);
    } catch {
      alert("コピーに失敗しました");
    }
  };

  const savePolish = async (inspectionId: string) => {
    await fetch(`/api/projects/${id}/polish`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inspectionId, text: polishText }),
    });
    setEditingPolishId(null);
    fetchProject();
  };

  // ── 完了報告そのものの編集（結果・作業日・本文） ──
  const [editingInspId, setEditingInspId] = useState<string | null>(null);
  const [showFinalOnly, setShowFinalOnly] = useState<Record<string, boolean>>({});
  const [inspResult, setInspResult] = useState<string>("");
  const [inspDates, setInspDates] = useState<string[]>([""]);
  const [inspNotes, setInspNotes] = useState("");
  const [savingInsp, setSavingInsp] = useState(false);

  const startEditInsp = (insp: Inspection) => {
    setEditingInspId(insp.id);
    setInspResult(insp.result);
    setInspDates(insp.workDates.length > 0 ? insp.workDates.map((d) => d.slice(0, 10)) : [insp.workDate.slice(0, 10)]);
    setInspNotes(insp.notes || "");
  };
  const saveInsp = async (inspectionId: string) => {
    setSavingInsp(true);
    try {
      const res = await fetch(`/api/projects/${id}/inspect`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionId, result: inspResult, workDates: inspDates.filter(Boolean), notes: inspNotes }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        alert(j.error || "保存に失敗しました");
        return;
      }
      setEditingInspId(null);
      fetchProject();
    } finally {
      setSavingInsp(false);
    }
  };

  const role = (session?.user as { role?: string })?.role;
    const [admDocs, setAdmDocs] = useState<{ id: string; originalName: string; url: string }[]>([]);
  // 準備中（担当未定）案件の振り分け
  const [assignList, setAssignList] = useState<{ id: string; name: string; companyName: string | null; role?: string; serviceAreas?: string[] }[]>([]);
  const [assignTo, setAssignTo] = useState("");
  const [assigning, setAssigning] = useState(false);
  useEffect(() => {
    if (role !== "ADMIN") return;
    fetch("/api/users").then((r) => (r.ok ? r.json() : [])).then((d) => {
      if (Array.isArray(d)) setAssignList(d.filter((u: { role: string; inviteToken?: string | null }) => u.role === "PARTNER" && !u.inviteToken));
    }).catch(() => {});
  }, [role]);
  const assignPartner = async () => {
    if (!assignTo || assigning) return;
    const target = assignList.find((u) => u.id === assignTo);
    if (!confirm(`「${target?.companyName || target?.name}」に振り分けますか？\n（相手に通知が届き、案件が見えるようになります）`)) return;
    setAssigning(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedToId: assignTo }),
    }).catch(() => {});
    setAssigning(false);
    fetchProject(true);
  };
  // 🔁 引き継ぎ実行（自社⇄協力会社どちら向きもこの1本）
  // 前任が協力会社の場合はサーバー側で「旧案件を完了（請求へ）＋続きの新案件を作成」する
  const doHandover = async () => {
    if (!handoverToId || savingHandover) return;
    const self = handoverToId === userId;
    const target = assignList.find((u) => u.id === handoverToId);
    const toName = self ? "自社" : (target?.companyName || target?.name || "");
    const prevIsPartner = !!project?.assignedTo && project.assignedTo.id !== userId;
    const msg = prevIsPartner
      ? `この案件を「${toName}」に引き継ぎますか？\n\n・${project?.assignedTo?.companyName || project?.assignedTo?.name}側はこの時点で完了となり、いつも通り請求を上げてもらえます\n・続きの作業は新しい案件として作られます\n・引き継いだことは協力会社には表示されません`
      : `この案件を「${toName}」に引き継ぎますか？\nこれまでの報告・写真・経費はそのまま残り、次の担当者にも見えます。\n（訪問日はリセットされます）`;
    if (!confirm(msg)) return;
    setSavingHandover(true);
    const res = await fetch(`/api/projects/${id}/handover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toId: handoverToId, note: handoverNoteInput.trim() }),
    }).catch(() => null);
    setSavingHandover(false);
    if (res?.ok) {
      const d = await res.json().catch(() => null);
      setHandoverOpen(false);
      setHandoverToId("");
      setHandoverNoteInput("");
      if (d?.newProjectId) {
        router.push(`/projects/${d.newProjectId}`);
      } else {
        fetchProject(true);
      }
    } else {
      const d = res ? await res.json().catch(() => null) : null;
      alert(d?.error || "引き継ぎに失敗しました");
    }
  };

  // 💰 経費の追加・削除
  const addExpense = async () => {
    if (!expLabel.trim() || !expAmount.trim() || savingExp) return;
    setSavingExp(true);
    const res = await fetch(`/api/projects/${id}/expenses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: expLabel.trim(), amount: expAmount }),
    }).catch(() => null);
    setSavingExp(false);
    if (res?.ok) {
      setExpLabel("");
      setExpAmount("");
      fetchProject(true);
    } else {
      const d = res ? await res.json().catch(() => null) : null;
      alert(d?.error || "経費の追加に失敗しました");
    }
  };
  const deleteExpense = async (expenseId: string) => {
    if (!confirm("この経費記録を削除しますか？")) return;
    await fetch(`/api/projects/${id}/expenses?expenseId=${expenseId}`, { method: "DELETE" }).catch(() => {});
    fetchProject(true);
  };

  const [admIntakeAt, setAdmIntakeAt] = useState<string | null>(null); // 受付ボックスに届いた日時
  useEffect(() => {
    if (role !== "ADMIN" || !id) return;
    fetch(`/api/projects/${id}/manage`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const docs: { id: string; originalName: string; url: string }[] = [];
        for (const it of d.intakes || []) docs.push({ id: it.id, originalName: it.originalName || "依頼書", url: `/api/intake/view?id=${it.id}` });
        if ((d.intakes || []).length > 0 && d.intakes[0].createdAt) setAdmIntakeAt(d.intakes[0].createdAt);
        for (const ph of d.attachedOriginals || []) docs.push({ id: ph.id, originalName: ph.originalName, url: ph.filename.startsWith("http") ? ph.filename : `/uploads/${ph.filename}` });
        setAdmDocs(docs);
      })
      .catch(() => {});
  }, [role, id]);

  const userId = (session?.user as { id?: string })?.id;
  const myName = (session?.user as { name?: string })?.name || "";
  const myCompany = (session?.user as { companyName?: string })?.companyName || "";

  // 📱 SMS定型文: アポ取り/折り返し連絡の下書きを自動作成してSMSアプリに渡す
  // （SMSアプリの送信前画面で必ず内容を確認・修正してもらう前提）
  const buildSmsHref = (p: { contractorPhone: string | null; contractorName: string | null; title: string; workType: string | null; contactTag: string | null; client?: { name: string } | null }) => {
    if (!p.contractorPhone) return "#";
    // 会社名と担当者名（自社=ライトアップコネクト／協力会社=その会社名＋本人名）
    // 入居者向けの名乗りはライトアップコネクトに統一（積水アプリの対応工事店表記と一致させる）
    const company = "ライトアップコネクト";
    const tantoName = role === "ADMIN" ? "小林" : myName;
    const tanto = tantoName ? `\n工事担当の${tantoName}と申します。` : "";
    // 依頼元の表記: 管理者は取引先名（積水等）、協力会社には取引先情報が無いため「管理会社様」
    // 入居者向けには支店名（北関東・埼玉等）は不要なので、積水系はシンプルに「積水ハウス様」
    const from = role === "ADMIN" && p.client?.name
      ? (p.client.name.includes("積水") ? "積水ハウス様" : `${p.client.name}様`)
      : "管理会社様";
    const work = p.workType || "電気設備の点検・修理";
    const body =
      `${p.title}\n` +
      `${p.contractorName ? `${p.contractorName}様` : "ご入居者様"}\n\n` +
      `お世話になります。\n` +
      `電気工事店の${company}${tanto}\n\n` +
      `${from}より「${work}」の件でご依頼をいただき、ご連絡いたしました。\n\n` +
      `本メッセージをご確認いただけましたら、お電話またはメッセージのご返信をいただけますと幸いです。\n\n` +
      `誠に恐れ入りますが、数日間ご連絡が確認できない場合は、システム・弊社管理の都合上いったん対応完了の扱いとなります。\n` +
      `その後ご対応が必要になりました際は、お手数ですが改めて${from}へご連絡のうえご依頼ください。よろしくお願いいたします。`;
    const num = p.contractorPhone.replace(/[^0-9+]/g, "");
    const enc = encodeURIComponent(body);
    // iOSは「&body=」、Androidは「?body=」
    const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
    return isIOS ? `sms:${num}&body=${enc}` : `sms:${num}?body=${enc}`;
  };

  // 📱 訪問確認用のSMS定型文（前日・当日の「お伺いします」連絡）
  const buildSmsVisitHref = (p: { contractorPhone: string | null; contractorName: string | null; title: string; workType: string | null; visitDate: string | null; visitTime: string | null }) => {
    if (!p.contractorPhone || !p.visitDate) return "#";
    const company = "ライトアップコネクト"; // 名乗りは統一（積水アプリの対応工事店表記と一致）
    const tantoName = role === "ADMIN" ? "小林" : myName;
    const tanto = tantoName ? `、工事担当の${tantoName}` : "";
    const v = new Date(p.visitDate);
    const today = new Date();
    const isToday = v.toDateString() === today.toDateString();
    const when = `${isToday ? "本日" : `${v.getMonth() + 1}月${v.getDate()}日`}${p.visitTime ? ` ${p.visitTime}` : ""}`;
    const work = p.workType || "電気設備の作業";
    const body =
      `${p.title}\n` +
      `${p.contractorName ? `${p.contractorName}様` : "ご入居者様"}\n\n` +
      `お世話になります。電気工事店の${company}${tanto}です。\n\n` +
      `${when}に「${work}」の作業でお伺いいたします。ご在宅のほどよろしくお願いいたします。\n\n` +
      `ご都合が悪くなった場合は、お手数ですがこの番号までご連絡ください。`;
    const num = p.contractorPhone.replace(/[^0-9+]/g, "");
    const enc = encodeURIComponent(body);
    const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
    return isIOS ? `sms:${num}&body=${enc}` : `sms:${num}?body=${enc}`;
  };

  // 📱 到着時間の連絡SMS（遅れそうな時など・時刻をその場で入力）
  const openSmsArrival = (p: { contractorPhone: string | null; contractorName: string | null; title: string }) => {
    if (!p.contractorPhone) return;
    const t = window.prompt("到着予定時刻を入力してください（例: 14:30頃）");
    if (!t || !t.trim()) return;
    const company = "ライトアップコネクト"; // 名乗りは統一（積水アプリの対応工事店表記と一致）
    const tantoName = role === "ADMIN" ? "小林" : myName;
    const tanto = tantoName ? `、工事担当の${tantoName}` : "";
    const body =
      `${p.title}\n` +
      `${p.contractorName ? `${p.contractorName}様` : "ご入居者様"}\n\n` +
      `お世話になります。電気工事店の${company}${tanto}です。\n\n` +
      `本日お伺いの到着時刻のご連絡です。${t.trim()}の到着を予定しております。\n` +
      `前後する場合は改めてご連絡いたします。よろしくお願いいたします。`;
    const num = p.contractorPhone.replace(/[^0-9+]/g, "");
    const enc = encodeURIComponent(body);
    const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
    window.location.href = isIOS ? `sms:${num}&body=${enc}` : `sms:${num}?body=${enc}`;
  };

  // 📱 完了報告用のSMS定型文（作業完了を入居者へシンプルに知らせる）
  const buildSmsDoneHref = (p: { contractorPhone: string | null; contractorName: string | null; title: string; workType: string | null }) => {
    if (!p.contractorPhone) return "#";
    const company = "ライトアップコネクト"; // 名乗りは統一（積水アプリの対応工事店表記と一致）
    const tantoName = role === "ADMIN" ? "小林" : myName;
    const tanto = tantoName ? `、工事担当の${tantoName}` : "";
    const work = p.workType || "電気設備の作業";
    const body =
      `${p.title}\n` +
      `${p.contractorName ? `${p.contractorName}様` : "ご入居者様"}\n\n` +
      `お世話になります。電気工事店の${company}${tanto}です。\n\n` +
      `「${work}」の作業が完了いたしましたので、ご報告いたします。\n\n` +
      `その後、気になる点や不具合などございましたら、この番号までご連絡ください。\n` +
      `この度はご協力いただきありがとうございました。`;
    const num = p.contractorPhone.replace(/[^0-9+]/g, "");
    const enc = encodeURIComponent(body);
    const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
    return isIOS ? `sms:${num}&body=${enc}` : `sms:${num}?body=${enc}`;
  };

  useEffect(() => {
    if (status === "unauthenticated") {
      const back = typeof window !== "undefined" ? window.location.pathname : `/projects/${id}`;
      router.push(`/login?callbackUrl=${encodeURIComponent(back)}`);
    }
  }, [status, router, id]);

  const fetchProject = (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    fetch(`/api/projects/${id}`)
      .then((r) => {
        if (r.status === 404 || r.status === 403) {
          setAccessError(true);
          setLoading(false);
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        if (data.error) { setAccessError(true); setLoading(false); return; }
        setProject(data);
        // 管理者は memo、協力会社は partnerMemo を編集
        if (!isRefresh) setMemoInput((role === "PARTNER" ? data.partnerMemo : data.memo) || "");
        if (!isRefresh && role === "ADMIN") {
          setAdm({
            sekisuiNumber: data.sekisuiNumber || "",
            managerName: data.managerName || "",
            afterManagerName: data.afterManagerName || "",
            salesAmount: data.salesAmount != null ? String(data.salesAmount) : "",
            materialCost: data.materialCost != null ? String(data.materialCost) : "",
          });
        }
        // visitDateを日付のみ（YYYY-MM-DD）に変換してセット
        if (data.visitDate) {
          const d = new Date(data.visitDate);
          const pad = (n: number) => String(n).padStart(2, "0");
          setVisitInput(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
        } else {
          setVisitInput("");
        }
        if (data.visitTime) {
          const m = data.visitTime.match(/^(\d+(?::\d+)?)(?:時)?〜(\d+(?::\d+)?)(?:時)?$/);
          const norm = (v: string) => (v.includes(":") ? v : `${v}:00`);
          if (m) { setVisitTimeFrom(norm(m[1])); setVisitTimeTo(m[2] ? norm(m[2]) : ""); }
          else { const m2 = data.visitTime.match(/^(\d+(?::\d+)?)/); if (m2) { setVisitTimeFrom(norm(m2[1])); setVisitTimeTo(""); } }
        } else {
          setVisitTimeFrom(""); setVisitTimeTo("");
        }
        setLoading(false);
        setRefreshing(false);
        setLastUpdated(new Date());
        // 既読としてlocalStorageに記録（閲覧した時刻を保存）
        try { localStorage.setItem(`proj-seen-${id}`, new Date().toISOString()); } catch {}
        // 相手のコメントを既読にする
        fetch(`/api/projects/${id}/comments`, { method: "PATCH" }).catch(() => {});
      });
  };

  useEffect(() => {
    if (status === "authenticated") fetchProject();
  }, [status, id]);

  // 自動更新（60秒ごと）。非表示タブでは止めて通信量を節約
  useEffect(() => {
    if (status !== "authenticated") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fetchProject(true);
    }, 60000);
    return () => clearInterval(timer);
  }, [status, id]);

  const updateQuoteStatus = async (quoteId: string, newStatus: string) => {
    setUpdating(true);
    await fetch(`/api/projects/${id}/quote`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quoteId, status: newStatus }),
    });
    fetchProject();
    setUpdating(false);
  };

  const downloadPdf = async () => {
    setPdfLoading(true);
    try {
      const res = await fetch(`/api/projects/${id}/pdf`);
      if (!res.ok) {
        alert("PDFの作成に失敗しました");
        return;
      }
      const blob = await res.blob();
      const filename = `依頼書_${project?.workType || project?.title || "依頼"}.pdf`;
      const file = new File([blob], filename, { type: "application/pdf" });
      // モバイル：共有シートで保存・共有（画面遷移しないので戻れなくなる問題を回避）
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: filename });
          return;
        } catch (err) {
          if ((err as Error).name === "AbortError") return; // ユーザーがキャンセル
        }
      }
      // PC等：新しいタブで開く
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } finally {
      setPdfLoading(false);
    }
  };

  const deleteProject = async () => {
    if (!confirm("この依頼を削除しますか？この操作は取り消せません。")) return;
    setUpdating(true);
    await fetch(`/api/projects/${id}`, { method: "DELETE" });
    window.location.href = "/dashboard";
  };

  const changeStatus = async (newStatus: string) => {
    const labels: Record<string, string> = {
      QUOTE_REQUESTED: "見積依頼",
      QUOTE_REVIEWING: "見積り中（確認済）",
      COMPLETED: "完了",
      CONFIRMED: "確認・完了",
      ACCEPTED: "受注",
      REJECTED: "差し戻し",
      PENDING: "進行中に戻す",
      REWORK: "再報告要求",
    };
    if (!confirm(`ステータスを「${labels[newStatus] ?? newStatus}」に変更しますか？`)) return;
    setUpdating(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    router.refresh();
    fetchProject();
    setUpdating(false);
  };

  // 完了済の案件を追加工事のため復活させる（受注状態に戻す）
  const reviveProject = async () => {
    if (!confirm("この案件を復活させますか？\n追加工事のため「受注済」に戻り、担当の協力会社に通知されます。\n（これまでの完了報告・写真はそのまま残ります）")) return;
    setUpdating(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ACCEPTED" }),
    });
    router.refresh();
    fetchProject();
    setUpdating(false);
  };

  const startInspection = async () => {
    setUpdating(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "INSPECTING" }),
    });
    fetchProject();
    setUpdating(false);
  };

  const sendComment = async () => {
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const res = await fetch(`/api/projects/${id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: commentText.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || `送信に失敗しました (${res.status})`);
        return;
      }
      setCommentText("");
      fetchProject();
    } catch {
      alert("送信に失敗しました。再度お試しください。");
    } finally {
      setSendingComment(false);
    }
  };

  const deleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    await fetch(`/api/projects/${id}/comments?commentId=${commentId}`, { method: "DELETE" });
    fetchProject();
    setDeletingCommentId(null);
  };

  const MAX_PROJECT_PHOTOS = 6; // 現場写真・PDFの上限
  const [projectPhotoEdit, setProjectPhotoEdit] = useState(false); // 現場写真の編集モード（🗑表示）
  const handleProjectPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    // 依頼書原本（非表示分）を除いた現在の枚数で判定
    const current = (project?.projectPhotos || []).filter((f) => !f.originalName.includes("依頼書原本")).length;
    const remaining = MAX_PROJECT_PHOTOS - current;
    if (remaining <= 0) {
      setPhotoUploadError(`現場写真・PDFは${MAX_PROJECT_PHOTOS}枚までです`);
      e.target.value = "";
      return;
    }
    if (Array.from(files).length > remaining) {
      setPhotoUploadError(`残り${remaining}枚しか追加できません`);
    }
    setUploadingPhoto(true);
    for (const file of Array.from(files).slice(0, remaining)) {
      try {
        let uploadFile = file;
        // 画像の場合は圧縮
        if (file.type.startsWith("image/")) {
          uploadFile = await new Promise<File>((resolve) => {
            const img = new window.Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
              const MAX = 1600; // 画質と容量のバランス（銘板・型番の判読性を確保）
              let w = img.width, h = img.height;
              if (w > MAX) { h = Math.round(h * MAX / w); w = MAX; }
              const canvas = document.createElement("canvas");
              canvas.width = w; canvas.height = h;
              const ctx = canvas.getContext("2d");
              if (!ctx) { resolve(file); return; }
              ctx.drawImage(img, 0, 0, w, h);
              canvas.toBlob((blob) => {
                URL.revokeObjectURL(url);
                if (!blob) { resolve(file); return; }
                resolve(new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" }));
              }, "image/jpeg", 0.8);
            };
            img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
            img.src = url;
          });
        }
        const formData = new FormData();
        formData.append("file", uploadFile);
        const res = await fetch(`/api/projects/${id}/photos`, { method: "POST", body: formData });
        if (!res.ok) setPhotoUploadError(`アップロード失敗 (${file.name})`);
      } catch {
        setPhotoUploadError(`エラーが発生しました (${file.name})`);
      }
    }
    fetchProject();
    setUploadingPhoto(false);
    e.target.value = "";
  };

  const handleDeleteProjectPhoto = async (photoId: string) => {
    if (!confirm("この写真/ファイルを削除しますか？")) return;
    setDeletingPhotoId(photoId);
    await fetch(`/api/projects/${id}/photos`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photoId }),
    });
    fetchProject();
    setDeletingPhotoId(null);
  };

  const toggleReaction = async (commentId: string, emoji: string) => {
    if (!userId) return;
    setReactionPickerId(null);
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        comments: prev.comments.map((c) => {
          if (c.id !== commentId) return c;
          const exists = c.reactions.some((r) => r.emoji === emoji && r.userId === userId);
          const reactions = exists
            ? c.reactions.filter((r) => !(r.emoji === emoji && r.userId === userId))
            : [...c.reactions, { emoji, userId }];
          return { ...c, reactions };
        }),
      };
    });
    await fetch(`/api/projects/${id}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commentId, emoji }),
    });
  };

  // 保留の設定/解除
  const setHold = async (onHold: boolean, reason?: string) => {
    setSavingHold(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ onHold, holdReason: reason || "" }),
    });
    setHoldPanelOpen(false);
    setHoldCustom("");
    fetchProject();
    setSavingHold(false);
  };

  const [savingContact, setSavingContact] = useState(false);
  const setContacted = async (contacted: boolean) => {
    setSavingContact(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contacted }),
    });
    fetchProject();
    setSavingContact(false);
  };

  const [loggingAttempt, setLoggingAttempt] = useState<string | null>(null);
  const [apptPanelOpen, setApptPanelOpen] = useState(false);
  const [apptDate, setApptDate] = useState("");
  const [apptFrom, setApptFrom] = useState("");
  const [apptTo, setApptTo] = useState("");

  // アポ取得＋訪問日を一度に登録
  const confirmAppointment = async (withDate: boolean) => {
    setSavingContact(true);
    const payload: Record<string, unknown> = { contacted: true };
    if (withDate && apptDate) {
      payload.visitDate = new Date(`${apptDate}T09:00:00`).toISOString();
      payload.visitTime = fmtTime(apptFrom, apptTo);
    }
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setApptPanelOpen(false);
    fetchProject();
    setSavingContact(false);
  };
  const logAttempt = async (label: string) => {
    setLoggingAttempt(label);
    // 一度連絡した事実を記録したら、アポ対応は完了扱い（要対応・要アポ表示から消える）
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactAttempt: label, contacted: true, contactMethod: "attempted" }),
    });
    await new Promise((r) => setTimeout(r, 100));
    fetchProject(true);
    setLoggingAttempt(null);
  };

  // 共用部：完了後メモ投函予定として記録（不出ログがある場合のみ選択可）
  const confirmNotePlan = async () => {
    if (!confirm("共用部不具合のため「完了後メモ投函予定」として記録しますか？\nアポ取りの要対応表示が消えます。")) return;
    setSavingContact(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contacted: true, contactMethod: "note" }),
    });
    fetchProject();
    setSavingContact(false);
  };

  // SMSで連絡した → アポ完了扱い（要対応・バッジが消える）
  const confirmSms = async () => {
    setSavingContact(true);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contacted: true, contactMethod: "sms" }),
    });
    fetchProject();
    setSavingContact(false);
  };

  const saveMemo = async () => {
    setSavingMemo(true);
    const field = role === "PARTNER" ? "partnerMemo" : "memo";
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: memoInput }),
    });
    setSavingMemo(false);
    setMemoSaved(true);
    setTimeout(() => setMemoSaved(false), 2000);
  };

  const saveVisitDate = async () => {
    setSavingVisit(true);
    const dateToSave = visitInput ? new Date(`${visitInput}T09:00:00`).toISOString() : null;
    const visitTime = fmtTime(visitTimeFrom, visitTimeTo);
    await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitDate: dateToSave, visitTime }),
    });
    fetchProject();
    setSavingVisit(false);
  };

  if (accessError) {
    return (
      <div className="min-h-full flex flex-col bg-gray-900">
        <Header />
        <div className="flex-1 flex items-center justify-center px-6">
          <div className="text-center max-w-sm">
            <p className="text-4xl mb-3">🔒</p>
            <p className="text-gray-200 font-medium mb-1">この案件は表示できません</p>
            <p className="text-sm text-gray-400 mb-1">担当外の案件か、別のアカウントでログインしている可能性があります。</p>
            <p className="text-xs text-gray-500 mb-5">
              {role === "PARTNER"
                ? "管理者アカウントの案件は協力会社アカウントでは開けません。管理者アカウントでログインし直してください。"
                : "案件が削除されたか、URLが正しくない可能性があります。"}
            </p>
            <div className="flex flex-col gap-2">
              <Link href="/dashboard" className="bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 transition">依頼一覧へ</Link>
              <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-xs text-gray-500 hover:text-gray-300 py-1">別のアカウントでログインし直す</button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (loading || !project) {
    return (
      <div className="min-h-full flex items-center justify-center bg-gray-900">
        <p className="text-gray-400">読み込み中...</p>
      </div>
    );
  }

  const isAssigned = project.assignedTo?.id === userId || (project.subAssignees ?? []).some((u) => u.id === userId);
  // 担当者（協力会社、または自分担当の管理者）は報告・受注操作が可能
  const canInspect = isAssigned && (role === "PARTNER" || role === "ADMIN");
  const isSelfJob = role === "ADMIN" && isAssigned; // 自社施工案件
  const isSekisui = !!project.client?.name?.includes("積水"); // 積水案件（管理ページに機密を集約）

  // 訪問予定日のラベル
  const getVisitLabel = (dateStr: string | null) => {
    if (!dateStr) return null;
    const visit = new Date(dateStr);
    const now = new Date();
    const diffDays = Math.ceil((visit.setHours(0,0,0,0) - now.setHours(0,0,0,0)) / 86400000);
    if (diffDays < 0) return { text: "訪問済み", color: "bg-gray-700 text-gray-400" };
    if (diffDays === 0) return { text: "今日", color: "bg-red-900/50 text-red-300" };
    if (diffDays === 1) return { text: "明日", color: "bg-orange-900/40 text-orange-300" };
    if (diffDays <= 3) return { text: `${diffDays}日後`, color: "bg-yellow-900/40 text-yellow-300" };
    return { text: `${diffDays}日後`, color: "bg-blue-900/30 text-blue-400" };
  };

  const visitLabel = getVisitLabel(project.visitDate);

  return (
    <div className="min-h-full flex flex-col bg-gray-900 [color-scheme:dark]">
      <Header />
      {collagePhotos && (
        <CollageEditor
          downloadName={project?.title}
          photos={collagePhotos}
          confirming={combining}
          onConfirm={confirmCollage}
          onCancel={() => { setCollagePhotos(null); setCollageInspId(null); }}
        />
      )}
      <main className="flex-1 max-w-2xl lg:max-w-[1700px] mx-auto w-full px-4 py-4 sm:py-6">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={() => router.back()} className="text-gray-500 hover:text-white text-lg">
            ←
          </button>
          <button
            onClick={() => fetchProject(true)}
            disabled={refreshing}
            className="text-gray-500 hover:text-blue-400 transition disabled:opacity-40 shrink-0 ml-auto"
            title="更新"
          >
            <span className={`text-base ${refreshing ? "animate-spin inline-block" : ""}`}>🔄</span>
          </button>
          <StatusBadge status={project.status} />
          <button
            onClick={downloadPdf}
            disabled={pdfLoading}
            className="text-xs text-gray-300 hover:text-gray-100 border border-gray-600 rounded px-2 py-1 disabled:opacity-50"
            title="依頼書をPDFで保存"
          >
            {pdfLoading ? "⏳ 作成中..." : "📄 依頼書"}
          </button>
          {role === "ADMIN" && (
            <div className="flex gap-2">
              <Link
                href={`/projects/${id}/edit`}
                className="text-xs text-blue-400 hover:text-blue-300 border border-blue-700 rounded px-2 py-1"
              >
                編集
              </Link>
              <button
                onClick={deleteProject}
                disabled={updating}
                className="text-xs text-red-500 hover:text-red-300 border border-red-700 rounded px-2 py-1 disabled:opacity-50"
              >
                削除
              </button>
            </div>
          )}
        </div>

        {/* ✅ 完了後連絡バナー（作業完了後、入居者/積水への連絡が済むまで） */}
        {project.afterContactRequired && ["INSPECTED", "CONFIRMED", "COMPLETED"].includes(project.status) && role === "ADMIN" && (
          !project.afterContactedAt ? (
            <div className="mb-4 bg-green-950/40 border border-green-700 rounded-xl p-4 flex items-center gap-3">
              <span className="text-xl shrink-0">✅</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-green-300">完了後の連絡が必要な案件です</p>
                <p className="text-xs text-green-400/80 mt-0.5">作業完了の連絡を入れたら「連絡した」を押してください{project.smsAllowed && project.contractorPhone ? "。SMSは完了報告の文面入りで開きます（送信前に確認を）" : ""}</p>
              </div>
              {project.smsAllowed && project.contractorPhone && (
                <a
                  href={buildSmsDoneHref(project)}
                  className="shrink-0 text-xs bg-blue-700 text-white rounded-lg px-3 py-2 font-bold hover:bg-blue-600 transition"
                >💬 SMSで完了報告</a>
              )}
              <button
                onClick={async () => {
                  await fetch(`/api/projects/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ afterContacted: true }),
                  });
                  fetchProject(true);
                }}
                className="shrink-0 text-xs bg-green-700 text-white rounded-lg px-3 py-2 font-bold hover:bg-green-600 transition"
              >連絡した</button>
            </div>
          ) : (
            <div className="mb-4 bg-gray-800/60 border border-gray-700 rounded-xl px-4 py-2.5 flex items-center justify-between">
              <p className="text-xs text-gray-400">✅ 完了後連絡済み（{new Date(project.afterContactedAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}）</p>
              <button
                onClick={async () => {
                  await fetch(`/api/projects/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ afterContacted: false }),
                  });
                  fetchProject(true);
                }}
                className="text-xs text-gray-500 hover:text-gray-300 underline"
              >取消</button>
            </div>
          )
        )}

        {/* 📞 入居者立ち会い・要連絡バナー */}
        {project.contactRequired && !["CONFIRMED", "COMPLETED", "REJECTED"].includes(project.status) && (
          !project.contactedAt ? (
            <div className="mb-4 bg-red-950/50 border border-red-700 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <span className="text-xl shrink-0">📞</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-red-300">{project.contactTag === "CALLBACK" ? "入居者への折り返し連絡が必要な案件です" : "入居者と訪問日程を合わせる必要がある案件です"}</p>
                  <p className="text-xs text-red-400 mt-0.5">
                    {project.contactTag === "CALLBACK"
                      ? "入居者（折り返し先）に連絡してください。連絡できたら下のボタンを押すと表示が消えます"
                      : "入居者（折り返し先）に連絡して訪問日程のアポイントを取ってください。アポが取れたら下のボタンを押すと表示が消えます"}
                  </p>
                  {project.contractorPhone && (
                    <div className="flex gap-2 flex-wrap mt-2">
                      <a href={`tel:${project.contractorPhone}`}
                        className="inline-flex items-center gap-1.5 text-sm text-red-200 bg-red-900/50 border border-red-700 rounded-lg px-3 py-1.5 hover:bg-red-900 transition">
                        📞 {project.contractorName ? `${project.contractorName} ` : ""}{project.contractorPhone}
                      </a>
                      {project.smsAllowed && (
                        <a href={buildSmsHref(project)}
                          className="inline-flex items-center gap-1.5 text-sm text-blue-200 bg-blue-900/50 border border-blue-700 rounded-lg px-3 py-1.5 hover:bg-blue-900 transition">
                          💬 SMSで連絡（定型文入り）
                        </a>
                      )}
                    </div>
                  )}
                  {project.smsAllowed && (
                    <p className="text-[11px] text-amber-300/90 mt-1.5">※ SMSには文面の下書きが自動で入ります。<span className="font-bold">送信前に必ず内容を確認・修正</span>してください（自動作成のため不自然な場合があります）</p>
                  )}
                </div>
              </div>
              {/* 連絡結果の記録（ワンタップでログ） */}
              {(role === "ADMIN" || isAssigned) && (
                <div className="mt-3">
                  <p className="text-xs text-red-400 mb-1.5">連絡した結果を記録（一度記録すればアポ対応は完了扱いになります）：</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {["☎ 不出・留守電吹き込み済", "☎ 不出・留守電なし"].map((label) => (
                      <button key={label}
                        onClick={() => logAttempt(label)}
                        disabled={loggingAttempt !== null}
                        className="text-xs bg-gray-800 text-gray-200 border border-gray-600 rounded-lg py-2 px-2 hover:border-red-500 hover:text-red-300 disabled:opacity-50 transition">
                        {loggingAttempt === label ? "記録中…" : label}
                      </button>
                    ))}
                  </div>
                  {project.smsAllowed && (
                    <button
                      onClick={confirmSms}
                      disabled={savingContact}
                      className="mt-2 w-full text-xs bg-green-700/40 text-green-200 border border-green-700 rounded-lg py-2 px-2 hover:bg-green-700/60 disabled:opacity-50 transition font-medium"
                    >
                      💬 SMSで連絡した（これでアポ完了・表示を消す）
                    </button>
                  )}
                </div>
              )}
              {/* 連絡履歴 */}
              {project.activityLogs.filter((l) => l.action === "CONTACT_ATTEMPT").length > 0 && (
                <div className="mt-3 bg-gray-900/60 border border-red-900/50 rounded-lg divide-y divide-gray-800">
                  {project.activityLogs.filter((l) => l.action === "CONTACT_ATTEMPT").map((l) => (
                    <div key={l.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                      <span className="text-gray-500 shrink-0">
                        {new Date(l.createdAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className="text-gray-200 flex-1 min-w-0 truncate">{l.detail}</span>
                      {l.user && <span className="text-gray-600 shrink-0">{l.user.name}</span>}
                    </div>
                  ))}
                </div>
              )}
              {(role === "ADMIN" || isAssigned) && (
                !apptPanelOpen ? (
                  <>
                  <button
                    onClick={() => setApptPanelOpen(true)}
                    className="mt-3 w-full bg-red-600 text-white rounded-xl py-2.5 text-sm font-bold hover:bg-red-700 transition"
                  >
                    ✓ アポイントが取れた
                  </button>
                  {(() => {
                    const hasNoAnswer = project.activityLogs.some(
                      (l) => l.action === "CONTACT_ATTEMPT" && (l.detail || "").includes("不出")
                    );
                    return (
                      <div className="mt-2">
                        <button
                          onClick={confirmNotePlan}
                          disabled={savingContact || !hasNoAnswer}
                          className={`w-full rounded-xl py-2 text-xs font-medium border transition ${
                            hasNoAnswer
                              ? "bg-gray-800 text-amber-300 border-amber-700 hover:bg-amber-900/30"
                              : "bg-gray-800/50 text-gray-600 border-gray-700 cursor-not-allowed"
                          }`}
                        >
                          📮 共用部のため「完了後メモ投函予定」にする
                        </button>
                        {!hasNoAnswer && (
                          <p className="text-xs text-gray-600 mt-1 text-center">※ 一度電話して「不出」を記録すると選べます</p>
                        )}
                      </div>
                    );
                  })()}
                  </>
                ) : (
                  <div className="mt-3 bg-gray-800 border border-green-700 rounded-xl p-3 space-y-2">
                    <p className="text-xs font-bold text-green-300">📅 決まった訪問日をそのまま登録できます</p>
                    <input
                      type="date"
                      value={apptDate}
                      onChange={(e) => setApptDate(e.target.value)}
                      className="w-full border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-green-500 [color-scheme:dark]"
                    />
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 shrink-0">時間帯</span>
                      <select value={apptFrom} onChange={(e) => setApptFrom(e.target.value)}
                        className="border border-gray-600 rounded-lg px-2 py-1.5 text-sm text-gray-100 bg-gray-700 focus:outline-none">
                        <option value="">--</option>
                        {HALF_HOURS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      <span className="text-gray-500">〜</span>
                      <select value={apptTo} onChange={(e) => setApptTo(e.target.value)}
                        className="border border-gray-600 rounded-lg px-2 py-1.5 text-sm text-gray-100 bg-gray-700 focus:outline-none">
                        <option value="">--</option>
                        {HALF_HOURS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => confirmAppointment(true)}
                      disabled={savingContact || !apptDate}
                      className="w-full bg-green-600 text-white rounded-xl py-2.5 text-sm font-bold hover:bg-green-700 disabled:opacity-40 transition"
                    >
                      {savingContact ? "登録中…" : "✓ アポ取得・訪問日を登録"}
                    </button>
                    <div className="flex items-center justify-between">
                      <button onClick={() => setApptPanelOpen(false)} className="text-xs text-gray-500 hover:text-gray-300">キャンセル</button>
                      <button
                        onClick={() => confirmAppointment(false)}
                        disabled={savingContact}
                        className="text-xs text-gray-400 hover:text-green-300 underline"
                      >
                        日程は後で入れる（アポ取得だけ記録）
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="mb-4 flex items-center gap-2 bg-green-950/40 border border-green-800 rounded-xl px-4 py-2.5">
              <span className="text-sm text-green-300">
                {project.contactMethod === "note" ? "📮 完了後メモ投函予定（共用部）" : project.contactMethod === "sms" ? "💬 SMSで連絡済み" : project.contactMethod === "attempted" ? "☎ 連絡済み（不通・対応義務は果たしています）" : "✓ アポイント済み"}（{new Date(project.contactedAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}）
              </span>
              {(role === "ADMIN" || isAssigned) && (
                <button onClick={() => setContacted(false)} disabled={savingContact}
                  className="ml-auto text-xs text-gray-500 hover:text-red-400 transition">
                  取り消す
                </button>
              )}
            </div>
          )
        )}

        {/* 保留バナー・保留操作（管理者・担当協力会社） */}
        {project.onHold ? (
          <div className="mb-4 bg-orange-950/50 border-2 border-orange-600 rounded-xl p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-bold text-orange-300">
                  ⏸ 保留中
                  {project.holdAt && (
                    <span className="ml-2 text-xs font-medium text-orange-400">
                      {Math.floor((Date.now() - new Date(project.holdAt).getTime()) / 86400000)}日経過
                    </span>
                  )}
                </p>
                <p className="text-sm text-orange-200 mt-1">{project.holdReason || "（理由未記入）"}</p>
                {project.holdByName && (
                  <p className="text-xs text-orange-500 mt-0.5">{project.holdByName} が保留にしました</p>
                )}
              </div>
              {(role === "ADMIN" || isAssigned) && (
                <button
                  onClick={() => setHold(false)}
                  disabled={savingHold}
                  className="bg-orange-600 text-white text-sm rounded-lg px-4 py-2 font-medium hover:bg-orange-700 disabled:opacity-50 transition shrink-0"
                >
                  {savingHold ? "…" : "▶ 保留を解除して再開"}
                </button>
              )}
            </div>
          </div>
        ) : (role === "ADMIN" || isAssigned) && !["CONFIRMED", "COMPLETED", "REJECTED"].includes(project.status) ? (
          <div className="mb-4">
            {!holdPanelOpen ? (
              <button
                onClick={() => setHoldPanelOpen(true)}
                className="w-full text-left text-xs text-gray-400 border border-gray-700 rounded-lg px-3 py-2 hover:border-orange-600 hover:text-orange-300 transition"
              >
                ⏸ 連絡が取れない・確認待ちのときは → この依頼を保留にする
              </button>
            ) : (
              <div className="bg-gray-800 border border-orange-700 rounded-xl p-4 space-y-2">
                <p className="text-xs font-bold text-orange-300">⏸ 保留の理由を選んでください</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {["入居者と連絡が取れない", "確認事項あり", "部品・手配待ち"].map((r) => (
                    <button
                      key={r}
                      onClick={() => setHold(true, r)}
                      disabled={savingHold}
                      className="text-sm bg-gray-700 text-gray-200 border border-gray-600 rounded-lg py-2 px-2 hover:border-orange-500 hover:text-orange-300 disabled:opacity-50 transition"
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={holdCustom}
                    onChange={(e) => setHoldCustom(e.target.value)}
                    placeholder="その他の理由を入力"
                    className="flex-1 min-w-0 border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <button
                    onClick={() => holdCustom.trim() && setHold(true, holdCustom.trim())}
                    disabled={savingHold || !holdCustom.trim()}
                    className="bg-orange-600 text-white text-sm rounded-lg px-4 py-2 hover:bg-orange-700 disabled:opacity-40 transition shrink-0"
                  >
                    保留にする
                  </button>
                </div>
                <button onClick={() => setHoldPanelOpen(false)} className="text-xs text-gray-500 hover:text-gray-300">キャンセル</button>
              </div>
            )}
          </div>
        ) : null}

        {/* 🔁 引き継ぎ案件の申し送り（次の担当者と管理者に表示） */}
        {project.handoverAt && !["CONFIRMED", "COMPLETED", "REJECTED"].includes(project.status) && (role === "ADMIN" || isAssigned) && (
          <div className="mb-4 bg-indigo-950/50 border-2 border-indigo-600 rounded-xl p-4">
            <p className="text-sm font-bold text-indigo-300">
              🔁 引き継ぎ案件
              <span className="ml-2 text-xs font-medium text-indigo-400">
                {new Date(project.handoverAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}引き継ぎ
                {role === "ADMIN" && project.handoverFromName ? `（前任: ${project.handoverFromName}）` : ""}
              </span>
            </p>
            {project.handoverNote && (
              <p className="text-sm text-indigo-100 mt-1.5 whitespace-pre-wrap">{project.handoverNote}</p>
            )}
            {project.inspections.length > 0 && (
              <p className="text-xs text-indigo-400/80 mt-2">これまでの報告・写真はこのページの「完了報告」にそのまま残っています</p>
            )}
          </div>
        )}

        {/* 🔁 引き継ぎ操作（管理者のみ・進行中の案件） */}
        {role === "ADMIN" && !["CONFIRMED", "COMPLETED", "REJECTED"].includes(project.status) && !project.onHold && (
          <div className="mb-4">
            {!handoverOpen ? (
              <button
                onClick={() => setHandoverOpen(true)}
                className="w-full text-left text-xs text-gray-400 border border-gray-700 rounded-lg px-3 py-2 hover:border-indigo-500 hover:text-indigo-300 transition"
              >
                🔁 別の担当者に回すときは → この案件を引き継ぐ（報告・写真・経費ごと）
              </button>
            ) : (
              <div className="bg-gray-800 border border-indigo-700 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold text-indigo-300">🔁 引き継ぎ先と申し送りを入力してください</p>
                <select
                  value={handoverToId}
                  onChange={(e) => setHandoverToId(e.target.value)}
                  className="w-full border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">引き継ぎ先を選択…</option>
                  {userId && project.assignedTo?.id !== userId && (
                    <option value={userId}>自社で対応（{myName}）</option>
                  )}
                  {assignList.filter((u) => u.id !== project.assignedTo?.id).map((u) => (
                    <option key={u.id} value={u.id}>{u.companyName || u.name}</option>
                  ))}
                </select>
                <textarea
                  value={handoverNoteInput}
                  onChange={(e) => setHandoverNoteInput(e.target.value)}
                  rows={3}
                  placeholder={"申し送りメモ（任意）\n例: 現地調査済み。既設配管は隠蔽、次回は機器交換をお願いします"}
                  className="w-full border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex items-center gap-3">
                  <button
                    onClick={doHandover}
                    disabled={savingHandover || !handoverToId}
                    className="bg-indigo-600 text-white text-sm font-bold rounded-lg px-4 py-2 hover:bg-indigo-700 disabled:opacity-40 transition"
                  >
                    {savingHandover ? "…" : "🔁 引き継ぐ"}
                  </button>
                  <button onClick={() => setHandoverOpen(false)} className="text-xs text-gray-500 hover:text-gray-300">キャンセル</button>
                </div>
                <p className="text-xs text-gray-500">
                  {project.assignedTo && project.assignedTo.id !== userId
                    ? "協力会社側はこの時点で完了となり、いつも通り請求を上げてもらえます。続きの作業は新しい案件として作られます（引き継いだことは協力会社には表示されません）。"
                    : "担当が切り替わって相手に通知が届き、訪問日はリセットされます。これまでの報告・写真・経費はそのまま次の担当者に見えます。"}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ▶ 次にやること（協力会社向け・ステータス連動で次の1手だけ提示） */}
        {role === "PARTNER" && isAssigned && !project.onHold && (() => {
          const s = project.status;
          const btn = "shrink-0 text-sm font-bold rounded-lg px-4 py-2.5 transition text-center";
          // 完了・確認待ちは「何もしなくていい」ことを伝える（安心表示）
          if (["CONFIRMED", "COMPLETED"].includes(s)) {
            return (
              <div className="flex items-center gap-3 bg-green-950/40 border border-green-800 rounded-xl px-4 py-3 mb-4">
                <span className="text-lg shrink-0">✅</span>
                <p className="text-sm text-green-300 font-medium">この依頼は完了済みです。おつかれさまでした！</p>
              </div>
            );
          }
          if (s === "INSPECTED" || s === "QUOTE_REVIEWING") {
            return (
              <div className="flex items-center gap-3 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 mb-4">
                <span className="text-lg shrink-0">⏳</span>
                <p className="text-sm text-gray-300">{s === "INSPECTED" ? "報告を確認中です。今やることはありません。" : "見積もりを確認中です。連絡をお待ちください。"}</p>
              </div>
            );
          }
          const action =
            s === "PENDING" ? { text: "この依頼を受けるか選んでください", label: "✓ 受注する", onClick: () => changeStatus("ACCEPTED") } :
            s === "REWORK" ? { text: "管理者から修正のお願いがあります", label: "📋 再報告する", href: `/projects/${id}/inspect` } :
            s === "QUOTE_REQUESTED" ? { text: "見積もりの提出をお願いします", label: "💰 見積もりを出す", href: `/projects/${id}/quote` } :
            s === "ACCEPTED" && !project.visitDate ? { text: "訪問日を決めて入力してください", label: "📅 訪問日を入れる", scrollTo: "visit-section" } :
            s === "ACCEPTED" ? { text: `訪問予定 ${new Date(project.visitDate!).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", weekday: "short" })}${project.visitTime ? ` ${project.visitTime}` : ""} — 作業が終わったら報告してください`, label: "📋 完了報告する", href: `/projects/${id}/inspect` } :
            null;
          if (!action) return null;
          return (
            <div className="flex items-center gap-3 bg-blue-950/50 border border-blue-700 rounded-xl px-4 py-3 mb-4">
              <span className="text-lg shrink-0">▶</span>
              <p className="text-sm text-blue-200 flex-1 min-w-0">{action.text}</p>
              {action.href ? (
                <Link href={action.href} className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>{action.label}</Link>
              ) : action.scrollTo ? (
                <button onClick={() => document.getElementById(action.scrollTo!)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                  className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>{action.label}</button>
              ) : (
                <button onClick={action.onClick} disabled={updating} className={`${btn} bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50`}>{action.label}</button>
              )}
            </div>
          );
        })()}

        {/* PC: 左=情報 / 右=チャット の2カラム。モバイルは従来順のまま */}
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_480px] lg:gap-6 lg:items-start">
        <div className="min-w-0">
        {/* 🕓 準備中: 担当未定 → ここから振り分け */}
        {role === "ADMIN" && !project.assignedTo && !["CONFIRMED", "COMPLETED", "REJECTED"].includes(project.status) && (
          <div className="mb-4 bg-sky-950/40 border border-sky-700 rounded-xl p-4">
            <p className="text-sm font-bold text-sky-300 mb-1">🕓 準備中の案件（担当未定）</p>
            <p className="text-xs text-sky-400/80 mb-3">協力会社にはまだ見えていません。対応OKが取れたら振り分けてください（相手に通知が届きます）</p>
            <div className="flex items-center gap-2">
              <select
                value={assignTo}
                onChange={(e) => setAssignTo(e.target.value)}
                className="flex-1 min-w-0 border border-sky-800 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="">担当を選択…</option>
                {userId && <option value={userId}>🔧 自分で施工</option>}
                {[...assignList.filter((u) => u.id !== userId)]
                  .sort((a, b) => (matchesServiceArea(a.serviceAreas, project.location) ? 0 : 1) - (matchesServiceArea(b.serviceAreas, project.location) ? 0 : 1))
                  .map((u) => {
                    const hit = matchesServiceArea(u.serviceAreas, project.location);
                    return <option key={u.id} value={u.id}>{hit ? "📍 " : ""}{u.companyName || u.name}</option>;
                  })}
              </select>
              <button
                onClick={assignPartner}
                disabled={!assignTo || assigning}
                className="shrink-0 bg-sky-600 text-white text-sm font-bold rounded-lg px-4 py-2 hover:bg-sky-700 disabled:opacity-50 transition"
              >{assigning ? "振り分け中…" : "振り分ける"}</button>
            </div>
          </div>
        )}
        {/* 基本情報 */}
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-3">
          <div className="col-span-2">
            <h2 className="text-base font-bold text-gray-100 leading-snug">{project.title}</h2>
            {project.materialSupplied && (
              <span className="inline-block mt-1.5 text-xs bg-teal-900/40 text-teal-300 border border-teal-700 px-2 py-0.5 rounded-full font-bold">
                📦 材料支給あり
              </span>
            )}
          </div>
          <div className="col-span-2">
            <p className="text-xs text-gray-400">住所</p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(project.location)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1 text-sm font-medium text-blue-300 hover:text-blue-200 hover:underline transition"
            >
              <span>📍</span>
              <span>{project.location}{project.roomNumber ? `　${project.roomNumber}` : ""}</span>
            </a>
            {project.autolock && (
              <p className="mt-1 text-sm">
                <span className="inline-flex items-center gap-1.5 bg-amber-950/50 border border-amber-700/60 rounded-lg px-2.5 py-1">
                  <span>🔑</span>
                  <span className="text-amber-200 font-bold tracking-wider">{project.autolock.code}</span>
                  {project.autolock.note && <span className="text-xs text-amber-300/80">{project.autolock.note}</span>}
                </span>
              </p>
            )}
          </div>
          {project.workType && (
            <div>
              <p className="text-xs text-gray-400">依頼名</p>
              <p className="text-sm text-gray-200 font-medium">{project.workType}</p>
            </div>
          )}
          {project.description && (
            <div className="col-span-2">
              <p className="text-xs text-gray-400">依頼内容</p>
              <p className="text-sm text-gray-200 whitespace-pre-wrap break-words overflow-hidden">{project.description}</p>
            </div>
          )}
          {project.receivedAt && (
            <div>
              <p className="text-xs text-gray-400">受付日時</p>
              <p className="text-sm text-gray-200">{project.receivedAt}</p>
            </div>
          )}

          {project.preferredContactAt && (
            <div>
              <p className="text-xs text-gray-400">連絡希望日時</p>
              <p className="text-sm text-gray-200">{project.preferredContactAt}</p>
            </div>
          )}
          {project.preferredVisitAt && (
            <div>
              <p className="text-xs text-gray-400">訪問希望日時</p>
              <p className="text-sm text-gray-200">{project.preferredVisitAt}</p>
            </div>
          )}
          {project.moveInDate && (
            <div>
              <p className="text-xs text-gray-400">入居開始日</p>
              <p className="text-sm text-gray-200">{project.moveInDate}</p>
            </div>
          )}
          {project.contractorName && (
            <div>
              <p className="text-xs text-gray-400">折り返し先名カナ</p>
              <p className="text-sm text-gray-200">{project.contractorName}</p>
            </div>
          )}
          {project.contractorPhone && (
            <div className="col-span-2">
              <p className="text-xs text-gray-400">折り返し先電話番号</p>
              <div className="flex items-center gap-3 flex-wrap">
                <a
                  href={`tel:${project.contractorPhone.replace(/[^0-9+]/g, "")}`}
                  className="text-sm font-medium text-blue-400 hover:underline whitespace-nowrap"
                >
                  📞 {project.contractorPhone}
                </a>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  project.smsAllowed ? "bg-blue-900/50 text-blue-300" : "bg-gray-700 text-gray-400"
                }`}>
                  SMS {project.smsAllowed ? "可" : "不可"}
                </span>
              </div>
            </div>
          )}

          <div>
            <p className="text-xs text-gray-400">緊急度</p>
            <span className={`inline-block text-xs px-2 py-1 rounded-full font-medium ${
              project.urgency === "HIGH"
                ? "bg-red-900/40 text-red-300"
                : project.urgency === "MEDIUM"
                ? "bg-yellow-900/40 text-yellow-300"
                : "bg-green-900/40 text-green-300"
            }`}>
              {project.urgency === "HIGH" ? "高" : project.urgency === "MEDIUM" ? "中" : "低"}
            </span>
          </div>
          {project.amount != null && !isSelfJob && (
            <div>
              <p className="text-xs text-gray-400">金額【税別】</p>
              {(() => {
                const changes = project.activityLogs.filter((l) => l.action === "AMOUNT_CHANGED");
                const prevAmounts = changes
                  .map((l) => l.detail?.split(" → ")[0])
                  .filter((s): s is string => !!s && s !== "未設定")
                  .filter((s, i, arr) => arr.indexOf(s) === i);
                const hasChange = changes.length > 0;
                return (
                  <div className="flex items-baseline gap-2 flex-wrap">
                    {prevAmounts.map((s) => (
                      <span key={s} className="text-sm text-gray-500 line-through">{s}</span>
                    ))}
                    <span className={`text-sm font-medium ${hasChange ? "text-orange-300" : "text-gray-100"}`}>
                      ¥{project.amount.toLocaleString()}
                    </span>
                    {hasChange && (
                      <span className="text-xs text-orange-500 bg-orange-900/30 border border-orange-800 px-1.5 py-0.5 rounded">変更済</span>
                    )}
                  </div>
                );
              })()}
              {Array.isArray(project.amountBreakdown) && project.amountBreakdown.length > 0 && (
                <div className="mt-1 space-y-0.5">
                  {project.amountBreakdown.map((r, i) => (
                    <p key={i} className="text-xs text-gray-400">
                      {r.date ? new Date(r.date + "T00:00:00").toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) : "日付未定"}　¥{(r.amount || 0).toLocaleString()}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {project.parkingInfo && (
            <div>
              <p className="text-xs text-gray-400">駐車場空き区画</p>
              <p className="text-sm text-gray-200">🅿️ {project.parkingInfo}</p>
            </div>
          )}
          {project.assignedTo && (
            <div>
              <p className="text-xs text-gray-400">担当協力会社</p>
              {(() => {
                const a = project.assignedTo!;
                const tel = a.phone?.replace(/[^0-9+]/g, "");
                const avatar = a.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.avatarUrl.startsWith("http") ? a.avatarUrl : `/uploads/${a.avatarUrl}`}
                    alt={a.name}
                    className="w-8 h-8 rounded-full object-cover border border-gray-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white border border-gray-700"
                    style={{ backgroundColor: a.color || "#9ca3af" }}>
                    {(a.companyName || a.name)[0]?.toUpperCase()}
                  </div>
                );
                const inner = (
                  <>
                    <span className="relative shrink-0">
                      {avatar}
                      {tel && <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-green-600 border border-gray-800 flex items-center justify-center text-[8px] leading-none">📞</span>}
                    </span>
                    <span className="text-sm text-gray-200 min-w-0 truncate">{a.companyName || a.name}</span>
                  </>
                );
                return tel ? (
                  <a href={`tel:${tel}`} className="flex items-center gap-2 mt-1 active:scale-[0.98] transition" title={`${a.companyName || a.name}に電話（${a.phone}）`}>
                    {inner}
                  </a>
                ) : (
                  <div className="flex items-center gap-2 mt-1">{inner}</div>
                );
              })()}
              {/* 共同担当（応援） */}
              {(project.subAssignees ?? []).length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-xs text-gray-500">共同担当</p>
                  {project.subAssignees.map((u) => {
                    const tel = u.phone?.replace(/[^0-9+]/g, "");
                    const avatar = u.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={u.avatarUrl.startsWith("http") ? u.avatarUrl : `/uploads/${u.avatarUrl}`} alt={u.name} className="w-6 h-6 rounded-full object-cover border border-gray-700" />
                    ) : (
                      <span className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white border border-gray-700" style={{ backgroundColor: u.color || "#9ca3af" }}>
                        {(u.companyName || u.name)[0]?.toUpperCase()}
                      </span>
                    );
                    const row = (
                      <>
                        <span className="relative shrink-0">
                          {avatar}
                          {tel && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-600 border border-gray-800 flex items-center justify-center text-[7px] leading-none">📞</span>}
                        </span>
                        <span className="text-sm text-gray-200 min-w-0 truncate">{u.companyName || u.name}</span>
                        {u.amount != null && (
                          <span className="text-xs text-gray-400 shrink-0">¥{u.amount.toLocaleString()}{u.id === userId ? "（あなたの応援費・税別）" : ""}</span>
                        )}
                      </>
                    );
                    return tel ? (
                      <a key={u.id} href={`tel:${tel}`} className="flex items-center gap-2 active:scale-[0.98] transition">{row}</a>
                    ) : (
                      <div key={u.id} className="flex items-center gap-2">{row}</div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="col-span-2">
            <p className="text-xs text-gray-400">依頼者</p>
            <div className="flex items-center gap-2 mt-1">
              {project.createdBy.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={project.createdBy.avatarUrl.startsWith("http") ? project.createdBy.avatarUrl : `/uploads/${project.createdBy.avatarUrl}`}
                  alt={project.createdBy.name}
                  className="w-6 h-6 rounded-full object-cover border border-gray-700"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-blue-900/50 flex items-center justify-center text-xs font-bold text-blue-400 border border-gray-700">
                  {project.createdBy.name[0]?.toUpperCase()}
                </div>
              )}
              <p className="text-sm text-gray-200">{project.createdBy.name}</p>
            </div>
          </div>
        </div>

        {/* 🔒 管理ページ（積水案件・管理者のみ。協力会社には非公開の情報を集約） */}
        {role === "ADMIN" && isSekisui && (
          <Link
            href={`/projects/${id}/manage`}
            className="lg:hidden flex items-center gap-3 bg-gray-800 border border-gray-600 rounded-xl px-4 py-3 mb-4 hover:border-blue-500 hover:bg-gray-750 transition"
          >
            <span className="text-lg">🔒</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-100">管理ページを開く</p>
              <p className="text-xs text-gray-400">依頼書原本・管理担当・積水請求売上・材料費（協力会社には非公開）</p>
            </div>
            <span className="text-gray-500">→</span>
          </Link>
        )}

        {/* 訪問予定日 */}
        {!(role === "PARTNER" && ["QUOTE_REQUESTED", "QUOTE_REVIEWING"].includes(project.status)) && (
        <div id="visit-section" className={`rounded-xl border p-5 mb-4 scroll-mt-20 ${!project.visitDate && isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status) ? "bg-amber-900/30 border-amber-700" : "bg-gray-800 border-gray-700"}`}>
          {(() => {
            // 訪問が明日/今日で、SMS可・未完了の案件には確認SMSの導線を出す
            if (!project.visitDate || !project.smsAllowed || !project.contractorPhone) return null;
            if (!["PENDING", "ACCEPTED", "REWORK"].includes(project.status)) return null;
            const v = new Date(project.visitDate);
            const now = new Date();
            const dayDiff = Math.floor((new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
            if (dayDiff < 0 || dayDiff > 1) return null;
            return (
              <div className="mb-3">
                <a href={buildSmsVisitHref(project)}
                  className="flex items-center gap-2 bg-blue-900/40 border border-blue-700 rounded-lg px-3 py-2 text-sm text-blue-200 hover:bg-blue-900/70 transition">
                  <span>💬</span>
                  <span className="flex-1">{dayDiff === 0 ? "本日" : "明日"}の訪問確認SMSを送る（文面入り・送信前に確認を）</span>
                  <span>→</span>
                </a>
                {dayDiff === 0 && (
                  <button
                    type="button"
                    onClick={() => openSmsArrival(project)}
                    className="mt-1.5 text-xs text-gray-400 hover:text-blue-300 underline underline-offset-2"
                  >⏰ 到着時間の連絡SMS（遅れそうな時など・時刻を入力して送信）</button>
                )}
              </div>
            );
          })()}
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-sm font-bold text-gray-100">📅 訪問予定日</h3>
            {!project.visitDate && isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status) && (
              <span className="text-xs bg-amber-900/40 text-amber-300 border border-amber-700 px-2 py-0.5 rounded-full font-medium">未設定</span>
            )}
          </div>
          {!project.visitDate && isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status) && (
            <p className="text-xs text-amber-300 mb-3">作業日が決まったら設定してください。管理者が日程を把握するために使います。</p>
          )}
          {project.visitDate && visitLabel && (
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <p className="text-sm font-medium text-gray-100">
                {new Date(project.visitDate).toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" })}
              </p>
              {project.visitTime && (
                <span className="text-sm font-medium text-blue-300">{project.visitTime}</span>
              )}
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${visitLabel.color}`}>
                {visitLabel.text}
              </span>
            </div>
          )}
          {!project.visitDate && !(isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status)) && (
            <p className="text-sm text-gray-500 mb-3">未設定</p>
          )}
          {/* 担当協力会社のみ・PENDING or ACCEPTED中は編集可 */}
          {isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status) ? (
            <>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={visitInput}
                  onChange={(e) => setVisitInput(e.target.value)}
                  className="flex-1 border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 [color-scheme:dark]"
                />
                <button
                  onClick={saveVisitDate}
                  disabled={savingVisit}
                  className="bg-blue-600 text-white text-sm px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition whitespace-nowrap"
                >
                  {savingVisit ? "保存中" : "保存"}
                </button>
                {project.visitDate && (
                  <button
                    onClick={() => { setVisitInput(""); setVisitTimeFrom(""); setVisitTimeTo(""); }}
                    className="text-gray-400 hover:text-red-400 text-sm px-2"
                    title="クリア"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs text-gray-400 shrink-0">時間帯</span>
                <select
                  value={visitTimeFrom}
                  onChange={(e) => setVisitTimeFrom(e.target.value)}
                  className="border border-gray-600 rounded-lg px-2 py-1.5 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">--</option>
                  {HALF_HOURS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <span className="text-gray-500">〜</span>
                <select
                  value={visitTimeTo}
                  onChange={(e) => setVisitTimeTo(e.target.value)}
                  className="border border-gray-600 rounded-lg px-2 py-1.5 text-sm text-gray-100 bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">--</option>
                  {HALF_HOURS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                {(visitTimeFrom || visitTimeTo) && (
                  <span className="text-xs text-blue-300 font-medium">
                    {fmtTime(visitTimeFrom, visitTimeTo) || ""}
                  </span>
                )}
              </div>
            </>
          ) : isAssigned && !["PENDING", "ACCEPTED"].includes(project.status) ? (
            <p className="text-xs text-gray-400 bg-gray-700/40 rounded-lg px-3 py-2">
              🔒 完了報告後は訪問予定日を変更できません
            </p>
          ) : null}
        </div>
        )}

        {/* 現場写真・PDF */}
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 mb-3">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-100">現場写真・PDF</h3>
            <div className="flex items-center gap-2">
            {role === "ADMIN" && (project.projectPhotos?.length ?? 0) > 0 && (
              <button
                onClick={() => setProjectPhotoEdit(!projectPhotoEdit)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition ${projectPhotoEdit ? "bg-red-600 text-white border-red-600" : "text-gray-300 border-gray-600 hover:border-red-500 hover:text-red-300"}`}
              >{projectPhotoEdit ? "完了" : "編集"}</button>
            )}
            <label className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border cursor-pointer transition ${uploadingPhoto ? "bg-gray-700 text-gray-500 border-gray-700" : "bg-blue-900/40 text-blue-400 border-blue-700 hover:bg-blue-900/50"}`}>
              <span>{uploadingPhoto ? "アップロード中..." : "＋ 追加"}</span>
              <input
                type="file"
                accept="image/*,.pdf"
                multiple
                className="hidden"
                disabled={uploadingPhoto}
                onChange={handleProjectPhotoUpload}
              />
            </label>
            </div>
          </div>
          {photoUploadError && <p className="text-xs text-red-500 mb-2">{photoUploadError}</p>}
          {project.projectPhotos && project.projectPhotos.length > 0 ? (
            (() => {
              const visiblePhotos = project.projectPhotos.filter((f) => !f.originalName.includes("依頼書原本"));
              const images = visiblePhotos.filter((f) => !f.originalName.toLowerCase().endsWith(".pdf"));
              const pdfs = visiblePhotos.filter((f) => f.originalName.toLowerCase().endsWith(".pdf"));
              return (
                <>
                  {images.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      {images.map((photo) => {
                        const url = photo.filename.startsWith("http") ? photo.filename : `/uploads/${photo.filename}`;
                        return (
                          <div key={photo.id} className="relative group">
                            <a href={url} target="_blank" rel="noopener noreferrer">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={photo.originalName}
                                className="w-full h-24 object-cover rounded-lg border border-gray-700 hover:opacity-80 transition"
                              />
                            </a>
                            {role === "ADMIN" && projectPhotoEdit && (
                              <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-3 rounded-lg">
                                {project.inspections.length > 0 && (
                                  <button
                                    onClick={async () => {
                                      if (!confirm(`「${photo.originalName}」を完了報告の写真へ移動しますか？`)) return;
                                      const inspId = project.inspections[project.inspections.length - 1].id;
                                      const res = await fetch(`/api/projects/${id}/photos`, {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ photoId: photo.id, toInspectionId: inspId }),
                                      });
                                      if (!res.ok) {
                                        const d = await res.json().catch(() => null);
                                        alert(d?.error || "移動に失敗しました");
                                      }
                                      fetchProject(true);
                                    }}
                                    title="完了報告の写真へ移動"
                                    className="bg-blue-600 text-white text-lg rounded-full w-10 h-10 flex items-center justify-center shadow-lg hover:bg-blue-700"
                                  >📋</button>
                                )}
                                <button
                                  onClick={() => handleDeleteProjectPhoto(photo.id)}
                                  disabled={deletingPhotoId === photo.id}
                                  title="削除"
                                  className="bg-red-600 text-white text-xl rounded-full w-10 h-10 flex items-center justify-center shadow-lg hover:bg-red-700 disabled:opacity-50"
                                >🗑</button>
                              </div>
                            )}
                            {role === "ADMIN" && !projectPhotoEdit && (
                              <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                                <a
                                  href={url}
                                  download={photo.originalName}
                                  className="bg-blue-600 text-white text-xs rounded px-1.5 py-0.5 hover:bg-blue-700"
                                >↓</a>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {pdfs.length > 0 && (
                    <div className="space-y-2">
                      {pdfs.map((pdf) => {
                        const url = pdf.filename.startsWith("http") ? pdf.filename : `/uploads/${pdf.filename}`;
                        return (
                          <div key={pdf.id} className="flex items-center justify-between bg-gray-700/40 border border-gray-700 rounded-lg px-3 py-2">
                            <a href={url} target="_blank" rel="noopener noreferrer"
                              className="text-sm text-blue-400 hover:underline flex items-center gap-2 min-w-0">
                              <span className="shrink-0">📄</span>
                              <span className="truncate">{pdf.originalName}</span>
                            </a>
                            {role === "ADMIN" && (
                              <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                <a href={url} download={pdf.originalName}
                                  className="text-xs text-green-400 border border-green-700 rounded px-2 py-0.5 hover:bg-green-900/30 transition">
                                  ↓ DL
                                </a>
                                <button
                                  onClick={() => handleDeleteProjectPhoto(pdf.id)}
                                  disabled={deletingPhotoId === pdf.id}
                                  className="text-xs text-red-400 border border-red-700 rounded px-2 py-0.5 hover:bg-red-900/30 transition disabled:opacity-50"
                                >削除</button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {role === "ADMIN" && images.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {images.map((photo) => {
                        const url = photo.filename.startsWith("http") ? photo.filename : `/uploads/${photo.filename}`;
                        return (
                          <a key={photo.id} href={url} download={photo.originalName}
                            className="text-xs text-blue-400 border border-blue-700 rounded px-2 py-1 hover:bg-blue-900/40 transition">
                            ↓ {photo.originalName}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()
          ) : (
            <p className="text-xs text-gray-500 text-center py-3">写真・PDFはありません</p>
          )}
        </div>

        {/* 管理者向けステータス操作 */}
        {role === "ADMIN" && ["INSPECTED", "QUOTE_REQUESTED", "QUOTE_REVIEWING"].includes(project.status) && (
          <div className="mb-4 bg-gray-800 rounded-xl border border-gray-700 p-4 space-y-2">
            <p className="text-xs font-bold text-gray-400 mb-3">管理者操作</p>
            <div className="flex flex-wrap gap-2">
              {project.status === "INSPECTED" && !isSelfJob && (
                <button
                  onClick={() => changeStatus("QUOTE_REQUESTED")}
                  disabled={updating}
                  className="flex-1 min-w-0 bg-orange-900/300 text-white text-sm rounded-lg py-2.5 font-medium hover:bg-orange-600 disabled:opacity-50 transition"
                >
                  📋 見積依頼する
                </button>
              )}
              {/* 完了ボタン：INSPECTED / QUOTE_REQUESTED / QUOTE_REVIEWING すべてで表示 */}
              <button
                onClick={() => changeStatus("CONFIRMED")}
                disabled={updating}
                className="flex-1 min-w-0 bg-green-600 text-white text-sm rounded-lg py-2.5 font-medium hover:bg-green-700 disabled:opacity-50 transition"
              >
                ✅ 確認・完了する
              </button>
              {!isSelfJob && (
              <button
                onClick={() => changeStatus("REWORK")}
                disabled={updating}
                className="flex-1 min-w-0 bg-gray-600 text-gray-300 text-sm rounded-lg py-2.5 font-medium hover:bg-red-900/40 hover:text-red-400 disabled:opacity-50 transition"
              >
                ↩ 差し戻す（再報告要求）
              </button>
              )}
            </div>
          </div>
        )}

        {/* 完了済案件の復活（管理者のみ）：追加工事に対応 */}
        {role === "ADMIN" && ["CONFIRMED", "COMPLETED"].includes(project.status) && (
          <div className="mb-4 bg-gray-800 rounded-xl border border-gray-700 p-4">
            <p className="text-xs font-bold text-gray-400 mb-2">管理者操作</p>
            <p className="text-xs text-gray-400 mb-3">追加工事などで、この完了済案件を再び進行中に戻せます。</p>
            <button
              onClick={reviveProject}
              disabled={updating}
              className="w-full bg-blue-600 text-white text-sm rounded-lg py-2.5 font-medium hover:bg-blue-700 disabled:opacity-50 transition"
            >
              🔄 追加工事のため復活する
            </button>
          </div>
        )}

        {/* 管理者: 関連工事の作成（過去案件から物件情報を引き継いで新規依頼） */}
        {role === "ADMIN" && ["CONFIRMED", "COMPLETED"].includes(project.status) && (
          <div className="mb-4 text-right">
            <Link
              href={`/projects/new?from=${id}`}
              className="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-2"
            >＋ この物件の関連工事を作成</Link>
          </div>
        )}

        {/* 管理者: 協力会社案件の代理完了報告（使用頻度低のため控えめなリンク） */}
        {role === "ADMIN" && !isAssigned && ["PENDING", "ACCEPTED", "REWORK"].includes(project.status) && (
          <div className="mb-4 text-right">
            <Link
              href={`/projects/${id}/inspect`}
              className="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-2"
            >📋 代理で完了報告を入力（管理者）</Link>
          </div>
        )}

        {/* 協力会社向けアクションボタン */}
        {canInspect && (
          <div className="mb-4 space-y-3">
            {/* PENDING：受注 or 差し戻し（自社案件は自分で登録済みなので受注不要→完了報告へ） */}
            {project.status === "PENDING" && !isSelfJob && (
              <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
                <p className="text-xs text-gray-400 mb-3 text-center">この依頼を受けますか？</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => changeStatus("REJECTED")}
                    disabled={updating}
                    className="bg-gray-700 text-gray-300 border border-gray-600 rounded-xl py-3 text-sm font-medium hover:bg-red-900/30 hover:text-red-400 hover:border-red-700 disabled:opacity-50 transition"
                  >
                    ✕ 辞退する
                  </button>
                  <button
                    onClick={() => changeStatus("ACCEPTED")}
                    disabled={updating}
                    className="bg-blue-600 text-white rounded-xl py-3 text-sm font-bold hover:bg-blue-700 disabled:opacity-50 transition shadow-sm"
                  >
                    ✓ 受注する
                  </button>
                </div>
              </div>
            )}
            {/* ACCEPTED（自社案件はPENDINGでも）：完了報告 */}
            {(project.status === "ACCEPTED" || (project.status === "PENDING" && isSelfJob)) && (
              <Link
                href={`/projects/${id}/inspect`}
                className="block w-full bg-green-600 text-white rounded-xl py-3 text-sm font-medium hover:bg-green-700 transition text-center"
              >
                📋 完了報告する
              </Link>
            )}
            {/* REWORK：再報告 */}
            {project.status === "REWORK" && (
              <div className="bg-amber-900/30 border border-amber-700 rounded-xl p-4">
                <p className="text-xs text-amber-300 font-medium mb-3 text-center">⚠ 管理者から内容の確認・修正を求められています</p>
                <Link
                  href={`/projects/${id}/inspect`}
                  className="block w-full bg-amber-900/300 text-white rounded-xl py-3 text-sm font-medium hover:bg-amber-600 transition text-center"
                >
                  📋 再報告する
                </Link>
              </div>
            )}
            {["QUOTE_REQUESTED", "QUOTE_REVIEWING"].includes(project.status) && !isSelfJob && (
              <Link
                href={`/projects/${id}/quote`}
                className="block w-full bg-orange-900/300 text-white rounded-xl py-3 text-sm font-medium hover:bg-orange-600 transition text-center"
              >
                見積もりを提出する
              </Link>
            )}
          </div>
        )}

        {/* 完了報告 */}
        {project.inspections.length > 0 && (
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 mb-3">
            <h3 className="text-sm font-bold text-gray-100 mb-3">完了報告</h3>
            {project.inspections.map((insp) => (
              <div key={insp.id} className="space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs px-2 py-1 rounded-full font-medium ${
                      insp.result === "REPAIR_NEEDED"
                        ? "bg-red-900/40 text-red-300"
                        : "bg-green-900/40 text-green-300"
                    }`}
                  >
                    {insp.result === "REPAIR_NEEDED" ? "修理が必要" : "問題なし"}
                  </span>
                  <span className="text-xs text-gray-300 font-medium">
                    🔧 作業日: {
                      insp.workDates.length > 1
                        ? insp.workDates.sort().map((d) => new Date(d).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })).join("・") + `（最終: ${new Date(insp.workDate).toLocaleDateString("ja-JP")}）`
                        : new Date(insp.workDate).toLocaleDateString("ja-JP")
                    }
                  </span>
                  <span className="text-xs text-gray-500">
                    {insp.inspector.companyName || insp.inspector.name}
                  </span>
                  {/* 編集ボタン: 管理者は全件、協力会社は自分の報告のみ */}
                  {editingInspId !== insp.id && (role === "ADMIN" || insp.inspectorId === userId) && (
                    <button
                      onClick={() => startEditInsp(insp)}
                      className="ml-auto text-xs text-gray-400 border border-gray-600 rounded px-2 py-1 hover:bg-gray-700 transition"
                    >
                      ✏️ 報告を編集
                    </button>
                  )}
                </div>
                {editingInspId === insp.id ? (
                  <div className="space-y-3 bg-gray-700/30 border border-gray-600 rounded-lg p-3">
                    {/* 作業結果 */}
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setInspResult("OK")}
                        className={`py-2 rounded-lg border-2 text-xs font-medium transition ${inspResult === "OK" ? "border-green-500 bg-green-900/30 text-green-300" : "border-gray-600 text-gray-300"}`}>✅ 問題なし</button>
                      <button type="button" onClick={() => setInspResult("REPAIR_NEEDED")}
                        className={`py-2 rounded-lg border-2 text-xs font-medium transition ${inspResult === "REPAIR_NEEDED" ? "border-red-500 bg-red-900/30 text-red-300" : "border-gray-600 text-gray-300"}`}>🔧 修理が必要</button>
                    </div>
                    {/* 作業日（複数日） */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-gray-300">作業日</label>
                        <button type="button" onClick={() => setInspDates([...inspDates, ""])} className="text-xs text-blue-400 border border-blue-700 rounded px-2 py-0.5 hover:bg-blue-900/40 transition">＋ 追加</button>
                      </div>
                      {inspDates.map((d, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <input type="date" value={d} onChange={(e) => setInspDates(inspDates.map((x, idx) => idx === i ? e.target.value : x))}
                            className="flex-1 border border-gray-600 rounded-lg px-3 py-1.5 text-sm text-gray-100 bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                          {inspDates.length > 1 && (
                            <button type="button" onClick={() => setInspDates(inspDates.filter((_, idx) => idx !== i))} className="text-gray-500 hover:text-red-500 text-sm px-2">✕</button>
                          )}
                        </div>
                      ))}
                    </div>
                    {/* 報告本文 */}
                    <div>
                      <label className="block text-xs font-bold text-gray-300 mb-1">報告内容</label>
                      <textarea value={inspNotes} onChange={(e) => setInspNotes(e.target.value)} rows={12}
                        className="w-full bg-gray-800 border border-gray-600 rounded-lg p-3 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      <p className="text-[11px] text-gray-500 mt-1">※ 本文を直すと積水向け清書は古いままになります。必要なら保存後に「再生成」してください。</p>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => setEditingInspId(null)} className="text-xs text-gray-400 px-3 py-1.5 hover:text-gray-200">キャンセル</button>
                      <button onClick={() => saveInsp(insp.id)} disabled={savingInsp || !inspDates.filter(Boolean).length}
                        className="text-xs bg-blue-600 text-white rounded-lg px-4 py-1.5 hover:bg-blue-700 disabled:opacity-50 transition">{savingInsp ? "保存中…" : "保存"}</button>
                    </div>
                  </div>
                ) : insp.editedAt && insp.originalNotes !== null ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs bg-amber-900/40 text-amber-300 border border-amber-700/60 rounded-full px-2 py-0.5 font-medium">
                        ✏️ 編集済み
                      </span>
                      <span className="text-[11px] text-gray-500">
                        {insp.editedByName ? `${insp.editedByName}が ` : ""}{new Date(insp.editedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}に修正
                      </span>
                      <button
                        onClick={() => setShowFinalOnly((p) => ({ ...p, [insp.id]: !p[insp.id] }))}
                        className="ml-auto text-[11px] text-gray-400 border border-gray-600 rounded px-2 py-0.5 hover:bg-gray-700 transition"
                      >
                        {showFinalOnly[insp.id] ? "差分を表示" : "修正後のみ表示"}
                      </button>
                    </div>
                    {showFinalOnly[insp.id] ? (
                      <p className="text-sm text-gray-200 whitespace-pre-wrap bg-gray-700/40 rounded-lg p-3">{insp.notes}</p>
                    ) : (
                      <>
                        <ReportDiff original={insp.originalNotes} edited={insp.notes || ""} />
                        <p className="text-[11px] text-gray-500">
                          <span className="text-red-400/70 line-through">取り消し線</span>＝元の報告、
                          <span className="text-emerald-300">緑</span>＝修正で追加した箇所
                        </p>
                      </>
                    )}
                  </div>
                ) : insp.notes && (
                  <p className="text-sm text-gray-200 whitespace-pre-wrap bg-gray-700/40 rounded-lg p-3">
                    {insp.notes}
                  </p>
                )}
                {/* AI清書（積水向け・管理者のみ） */}
                {role === "ADMIN" && insp.notes && (
                  <div className="bg-indigo-900/30 border border-indigo-700/60 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs font-bold text-indigo-300">✨ 積水向け清書</p>
                      <div className="flex gap-1.5">
                        {insp.polishedReport && editingPolishId !== insp.id && (
                          <>
                            <button
                              onClick={() => copyPolish(insp.polishedReport!, insp.id)}
                              className="text-xs bg-indigo-600 text-white rounded px-2.5 py-1 hover:bg-indigo-700 transition"
                            >
                              {copiedPolishId === insp.id ? "✓ コピーしました" : "📋 コピー"}
                            </button>
                            <button
                              onClick={() => { setEditingPolishId(insp.id); setPolishText(insp.polishedReport!); }}
                              className="text-xs text-indigo-300 border border-indigo-700 rounded px-2 py-1 hover:bg-indigo-900/50 transition"
                            >
                              編集
                            </button>
                          </>
                        )}
                        {editingPolishId !== insp.id && (
                          <button
                            onClick={() => generatePolish(insp.id)}
                            disabled={polishingId === insp.id}
                            className="text-xs text-indigo-300 border border-indigo-700 rounded px-2 py-1 hover:bg-indigo-900/50 disabled:opacity-50 transition"
                          >
                            {polishingId === insp.id ? "清書中…" : insp.polishedReport ? "再生成" : "✨ 清書を作成"}
                          </button>
                        )}
                      </div>
                    </div>
                    {editingPolishId === insp.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={polishText}
                          onChange={(e) => setPolishText(e.target.value)}
                          rows={10}
                          className="w-full bg-gray-900/60 border border-indigo-700 rounded-lg p-3 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <div className="flex gap-2 justify-end">
                          <button onClick={() => setEditingPolishId(null)} className="text-xs text-gray-400 px-2 py-1 hover:text-gray-200">キャンセル</button>
                          <button onClick={() => savePolish(insp.id)} className="text-xs bg-indigo-600 text-white rounded px-3 py-1 hover:bg-indigo-700 transition">保存</button>
                        </div>
                      </div>
                    ) : insp.polishedReport ? (
                      <>
                        <p className="text-sm text-gray-100 whitespace-pre-wrap bg-gray-900/50 rounded-lg p-3">{insp.polishedReport}</p>
                        {(polishWarnings[insp.id]?.length ?? 0) > 0 && (
                          <div className="bg-amber-900/30 border border-amber-700/60 rounded-lg p-2.5">
                            <p className="text-xs font-bold text-amber-300 mb-1">⚠ 入力内容から判断できなかった事項（送信前に確認）</p>
                            <ul className="space-y-0.5">
                              {polishWarnings[insp.id].map((u, i) => (
                                <li key={i} className="text-xs text-amber-200">・{u}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-indigo-300/70">協力会社の報告をAIが積水ハウス向けの報告文に清書します。作成後はコピーしてそのまま送れます。</p>
                    )}
                  </div>
                )}
                {insp.photos.length === 0 && role === "ADMIN" && (
                  <label className={`inline-flex items-center gap-1.5 text-xs rounded-lg px-3 py-1.5 border transition cursor-pointer ${addingPhotos ? "bg-gray-700 text-gray-500 border-gray-600" : "text-sky-300 border-sky-700 hover:bg-sky-900/40"}`}>
                    {addingPhotos ? "追加中..." : "📷 ＋ この報告に写真を追加（管理者）"}
                    <input type="file" accept="image/*" multiple className="hidden" disabled={addingPhotos} onChange={(e) => addPhotosToInspection(insp.id, e)} />
                  </label>
                )}
                {insp.photos.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-xs text-gray-400">作業写真 ({insp.photos.length}枚)</p>
                    {(["before", "during", "after", "other"] as const).map((cat) => {
                      const labels: Record<string, string> = { before: "点検前", during: "点検中", after: "点検後", other: "その他" };
                      const catPhotos = insp.photos.filter((p) => (p.category || "before") === cat);
                      if (catPhotos.length === 0) return null;
                      return (
                        <div key={cat}>
                          <p className="text-xs font-semibold text-gray-400 mb-1">{labels[cat]}</p>
                          <div className="grid grid-cols-3 gap-2">
                            {catPhotos.map((photo) => {
                              const url = photo.filename.startsWith("http") ? photo.filename : `/uploads/${photo.filename}`;
                              return (
                                <div key={photo.id} className="relative group">
                                  <a href={url} target="_blank" rel="noopener noreferrer">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={url} alt={photo.originalName} className="w-full h-24 object-cover rounded-lg border border-gray-700 hover:opacity-80 transition" />
                                  </a>
                                  {role === "ADMIN" && (
                                    <a href={`/api/photos/${photo.id}/file`} download={photo.originalName} className="absolute bottom-1 right-1 bg-blue-600 text-white text-xs rounded px-1.5 py-0.5 opacity-0 group-hover:opacity-100 transition">↓</a>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {role === "ADMIN" && (
                      <div className="mt-2">
                        {/* まとめる前提の運用: 整理パネルを開かなくても全写真で即まとめ編集へ（中で名前変更・🗑削除もできる） */}
                        {insp.photos.length >= 2 && (
                          <button
                            onClick={() => openCollage(insp.id, insp.photos)}
                            disabled={combining}
                            className="text-xs bg-purple-600 text-white font-bold rounded-lg px-3 py-1.5 border border-purple-600 hover:bg-purple-700 disabled:opacity-50 transition mr-2"
                          >{combining ? "合成中..." : "🧩 写真をまとめる"}</button>
                        )}
                        <button
                          onClick={() => {
                            if (photoOrganizeId === insp.id) { setPhotoOrganizeId(null); return; }
                            setPhotoOrganizeId(insp.id);
                            setPhotoNames({});
                            setPhotoSelected({});
                          }}
                          className={`text-xs rounded-lg px-3 py-1.5 border transition ${photoOrganizeId === insp.id ? "bg-blue-600 text-white border-blue-600" : "text-blue-300 border-blue-700 hover:bg-blue-900/40"}`}
                        >🗂 写真の名前変更・持ち出し</button>
                        {photoOrganizeId === insp.id && (
                          <div className="mt-2 bg-gray-900/60 border border-blue-800/60 rounded-xl p-3 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[11px] text-gray-400 flex-1">名前は書き換えると<span className="text-gray-200">自動で保存</span>。写真をPCへドラッグすると新しい名前で保存。まとめたい時は☑して「ダウンロード」。</p>
                              <button
                                onClick={() => { setReorderMode(!reorderMode); setPickedPhotoId(null); }}
                                className={`shrink-0 text-xs rounded-lg px-3 py-1.5 border transition ${reorderMode ? "bg-blue-600 text-white border-blue-600" : "text-blue-300 border-blue-700 hover:bg-blue-900/40"}`}
                              >↕ 並び替え</button>
                            </div>
                            {reorderMode && (
                              <div className="bg-gray-800/80 border border-blue-800/60 rounded-lg p-2.5">
                                <p className="text-[11px] text-blue-300 mb-2">{pickedPhotoId ? "移動先の写真をタップ（もう一度同じ写真で解除）" : "動かしたい写真をタップ（ドラッグでもOK）"}</p>
                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                                  {insp.photos.map((photo, ri) => (
                                    <div
                                      key={photo.id}
                                      draggable
                                      onDragStart={(e) => { reorderDragId.current = photo.id; e.dataTransfer.setData("text/plain", "reorder"); }}
                                      onDragEnd={() => { reorderDragId.current = null; }}
                                      onDragOver={(e) => { if (reorderDragId.current) e.preventDefault(); }}
                                      onDrop={(e) => { if (reorderDragId.current) { e.preventDefault(); reorderTo(insp, photo.id); } }}
                                      onClick={() => tapReorder(insp, photo.id)}
                                      className={`relative rounded-md overflow-hidden border-2 cursor-pointer transition ${pickedPhotoId === photo.id ? "border-blue-400 ring-2 ring-blue-400/50 scale-95" : "border-gray-700 hover:border-blue-500"}`}
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={photo.filename.startsWith("http") ? photo.filename : `/uploads/${photo.filename}`}
                                        alt=""
                                        className="w-full h-16 object-cover pointer-events-none select-none"
                                      />
                                      <span className="absolute top-0.5 left-0.5 bg-gray-950/80 text-gray-200 text-[10px] font-bold rounded px-1">{ri + 1}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div className="space-y-4">
                              {insp.photos.map((photo, pi) => {
                                const catLabels: Record<string, string> = { before: "点検前", during: "点検中", after: "点検後", other: "その他" };
                                return (
                                <div key={photo.id} className="bg-gray-800/80 border border-gray-700 rounded-lg overflow-hidden">
                                  <div className="relative bg-black/40">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={photo.filename.startsWith("http") ? photo.filename : `/uploads/${photo.filename}`}
                                      alt={photoDisplayName(photo)}
                                      draggable
                                      onDragStart={(e) => {
                                        const name = photoDisplayName(photo) || "photo";
                                        const fname = /\.(jpe?g|png|gif|webp)$/i.test(name) ? name : name + ".jpg";
                                        e.dataTransfer.setData(
                                          "DownloadURL",
                                          `image/jpeg:${fname}:${window.location.origin}/api/photos/${photo.id}/file?name=${encodeURIComponent(name)}`
                                        );
                                      }}
                                      className="w-full max-h-80 object-contain cursor-grab active:cursor-grabbing"
                                    />
                                    <label className="absolute top-2 left-2 flex items-center gap-1.5 bg-gray-900/80 rounded-lg px-2 py-1.5 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={!!photoSelected[photo.id]}
                                        onChange={(e) => setPhotoSelected((prev) => ({ ...prev, [photo.id]: e.target.checked }))}
                                        className="w-5 h-5 accent-blue-500"
                                      />
                                      <span className="text-[11px] text-gray-300">{pi + 1}/{insp.photos.length}・{catLabels[photo.category || "before"] || ""}</span>
                                    </label>

                                  </div>
                                  <input
                                    type="text"
                                    value={photoDisplayName(photo)}
                                    onChange={(e) => setPhotoNames((prev) => ({ ...prev, [photo.id]: e.target.value }))}
                                    onBlur={() => autoSavePhotoName(photo)}
                                    placeholder="写真の名前（自動保存）"
                                    className="w-full bg-gray-900/60 border-0 border-t border-gray-700 focus:outline-none focus:bg-gray-900 text-sm text-gray-100 px-3 py-2.5"
                                  />
                                </div>
                                );
                              })}
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                onClick={() => downloadSelected(insp.photos)}
                                disabled={insp.photos.every((ph) => !photoSelected[ph.id])}
                                className="text-xs text-green-300 border border-green-700 rounded-lg px-3 py-1.5 hover:bg-green-900/40 disabled:opacity-40 transition"
                              >↓ 選択した写真をダウンロード（{insp.photos.filter((ph) => !!photoSelected[ph.id]).length}枚）</button>
                              <button
                                onClick={() => openCollage(insp.id, insp.photos)}
                                disabled={combining || insp.photos.length < 2}
                                className="text-xs text-purple-300 border border-purple-700 rounded-lg px-3 py-1.5 hover:bg-purple-900/40 disabled:opacity-40 transition"
                                title="選択していなければ全写真が対象になります"
                              >{(() => { const n = insp.photos.filter((ph) => !!photoSelected[ph.id]).length; return combining ? "合成中..." : `🧩 1枚にまとめて置き換え${n >= 2 ? `（選択${n}枚）` : "（全部）"}`; })()}</button>
                              <label className={`text-xs rounded-lg px-3 py-1.5 border transition cursor-pointer ${addingPhotos ? "bg-gray-700 text-gray-500 border-gray-600" : "text-sky-300 border-sky-700 hover:bg-sky-900/40"}`}>
                                {addingPhotos ? "追加中..." : "＋ 写真を追加"}
                                <input type="file" accept="image/*" multiple className="hidden" disabled={addingPhotos} onChange={(e) => addPhotosToInspection(insp.id, e)} />
                              </label>
                              <button
                                onClick={() => deleteSelectedPhotos(insp.photos)}
                                disabled={deletingPhotos || insp.photos.every((ph) => !photoSelected[ph.id])}
                                className="text-xs text-red-300 border border-red-800 rounded-lg px-3 py-1.5 hover:bg-red-900/40 disabled:opacity-40 transition"
                              >{deletingPhotos ? "削除中..." : `🗑 選択した写真を削除（${insp.photos.filter((ph) => !!photoSelected[ph.id]).length}枚）`}</button>
                              <button
                                onClick={() => {
                                  const all = insp.photos.every((ph) => !!photoSelected[ph.id]);
                                  const next: Record<string, boolean> = { ...photoSelected };
                                  insp.photos.forEach((ph) => { next[ph.id] = !all; });
                                  setPhotoSelected(next);
                                }}
                                className="text-xs text-gray-400 border border-gray-600 rounded-lg px-3 py-1.5 hover:bg-gray-800 transition"
                              >{insp.photos.every((ph) => !!photoSelected[ph.id]) ? "選択解除" : "すべて選択"}</button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 見積もり */}
        {project.quotes.length > 0 && (
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-5">
            <h3 className="text-sm font-bold text-gray-100 mb-3">見積もり</h3>
            {project.quotes.map((quote) => (
              <div key={quote.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-100">
                    {quote.amount ? `¥${quote.amount.toLocaleString()}` : "金額未記入"}
                  </span>
                  <span className="text-xs px-2 py-1 rounded-full font-medium bg-green-900/40 text-green-300">
                    提出済み
                  </span>
                </div>
                {quote.notes && (
                  <p className="text-sm text-gray-300 whitespace-pre-wrap bg-gray-700/40 rounded-lg p-3">
                    {quote.notes}
                  </p>
                )}
                {quote.filename && (
                  <div className="flex gap-2 flex-wrap">
                    <a
                      href={quote.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-400 hover:underline flex items-center gap-1"
                    >
                      📎 見積書を開く
                    </a>
                    {role === "ADMIN" && (
                      <a
                        href={quote.filename}
                        download
                        className="text-xs text-green-400 border border-green-700 rounded px-2 py-0.5 hover:bg-green-900/30 transition"
                      >
                        ↓ ダウンロード
                      </a>
                    )}
                  </div>
                )}
                <p className="text-xs text-gray-500">
                  {new Date(quote.createdAt).toLocaleDateString("ja-JP")} /{" "}
                  {quote.submittedBy.companyName || quote.submittedBy.name}
                </p>

              </div>
            ))}
          </div>
        )}

        </div>

        <div className="min-w-0 lg:sticky lg:top-4">
        {/* 🔒 管理者情報（PCのみ・管理ページを開かずに確認/編集できるクイックカード） */}
        {role === "ADMIN" && (
          <div className="bg-gray-800 rounded-xl border border-amber-700/50 p-4 mb-4 mt-4 lg:mt-0">
            <button
              type="button"
              onClick={() => setAdmOpen(!admOpen)}
              className="w-full flex items-center justify-between lg:pointer-events-none"
            >
              <p className="text-sm font-bold text-amber-300">🔒 管理者情報 <span className="text-[10px] font-normal text-gray-500">協力会社には非表示</span></p>
              <span className="flex items-center gap-2">
                {admSaved && <span className="text-[11px] text-green-400">✓ 保存</span>}
                <span className="text-gray-500 text-xs lg:hidden">{admOpen ? "▲" : "▼"}</span>
              </span>
            </button>
            <div className={`grid-cols-2 gap-x-3 gap-y-2.5 mt-3 ${admOpen ? "grid" : "hidden lg:grid"}`}>
              {project.client && (
                <div className="col-span-2">
                  <p className="text-[11px] text-gray-500 mb-0.5">取引先</p>
                  <p className="text-sm text-gray-100 flex items-center gap-1.5">
                    {project.client.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: project.client.color }} />}
                    {project.client.name}
                  </p>
                </div>
              )}
              {admIntakeAt && (
                <div className="col-span-2">
                  <p className="text-[11px] text-gray-500 mb-0.5">受付ボックス受信</p>
                  <p className="text-sm text-gray-200">📥 {new Date(admIntakeAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              )}
              {isSekisui && (
                <div className="col-span-2">
                  <p className="text-[11px] text-gray-500 mb-0.5">積水受付番号</p>
                  <input value={adm.sekisuiNumber}
                    onChange={(e) => setAdm({ ...adm, sekisuiNumber: e.target.value })}
                    onBlur={() => saveAdm({ sekisuiNumber: adm.sekisuiNumber || null })}
                    placeholder="受付番号"
                    className="w-full border border-gray-600 rounded-lg px-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              )}
              <div>
                <p className="text-[11px] text-gray-500 mb-0.5">管理担当</p>
                <input value={adm.managerName}
                  onChange={(e) => setAdm({ ...adm, managerName: e.target.value })}
                  onBlur={() => saveAdm({ managerName: adm.managerName || null })}
                  placeholder="担当者名"
                  className="w-full border border-gray-600 rounded-lg px-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <p className="text-[11px] text-gray-500 mb-0.5">アフター担当</p>
                <input value={adm.afterManagerName}
                  onChange={(e) => setAdm({ ...adm, afterManagerName: e.target.value })}
                  onBlur={() => saveAdm({ afterManagerName: adm.afterManagerName || null })}
                  placeholder="担当者名"
                  className="w-full border border-gray-600 rounded-lg px-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500" />
              </div>
              <div>
                <p className="text-[11px] text-gray-500 mb-0.5">売上{isSekisui ? "（積水請求・税別）" : "（税別）"}</p>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-sm">¥</span>
                  <input inputMode="numeric" value={adm.salesAmount}
                    disabled={Array.isArray(project.salesBreakdown) && project.salesBreakdown.length > 0}
                    onChange={(e) => setAdm({ ...adm, salesAmount: e.target.value })}
                    onBlur={() => saveAdm({ salesAmount: admNum(adm.salesAmount) })}
                    placeholder="0"
                    className="w-full border border-gray-600 rounded-lg pl-6 pr-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-60" />
                </div>
              </div>
              <div>
                <p className="text-[11px] text-gray-500 mb-0.5">材料費</p>
                <div className="relative">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-sm">¥</span>
                  <input inputMode="numeric" value={adm.materialCost}
                    onChange={(e) => setAdm({ ...adm, materialCost: e.target.value })}
                    onBlur={() => saveAdm({ materialCost: admNum(adm.materialCost) })}
                    placeholder="0"
                    className="w-full border border-gray-600 rounded-lg pl-6 pr-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </div>
              </div>
              {Array.isArray(project.salesBreakdown) && project.salesBreakdown.length > 0 && (
                <div className="col-span-2">
                  {project.salesBreakdown.map((r, i) => (
                    <p key={i} className="text-[11px] text-amber-300/90">
                      {r.date ? new Date(r.date + "T00:00:00").toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) : "日付未定"}{r.label ? `　${r.label}` : ""}　¥{(r.amount || 0).toLocaleString()}
                    </p>
                  ))}
                  <p className="text-[10px] text-gray-500 mt-0.5">売上は内訳の合計（変更は編集ページから）</p>
                </div>
              )}
              {admDocs.length > 0 && (
                <div className="col-span-2">
                  <p className="text-[11px] text-gray-500 mb-1">依頼書原本</p>
                  <div className="flex flex-wrap gap-1.5">
                    {admDocs.map((d) => (
                      <a key={d.id} href={d.url} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-sky-300 border border-sky-800 rounded-lg px-2.5 py-1 hover:bg-sky-900/40 transition truncate max-w-[220px]">
                        📄 {d.originalName.replace("【依頼書原本】", "")}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {/* 💰 経費記録（部品代など）。管理者=全件＋合計 / 協力会社=自分の記録のみ */}
        {(role === "ADMIN" || isAssigned) && (
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-4 mb-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-gray-100">💰 経費記録</p>
              {(project.expenses ?? []).length > 0 && (
                <p className="text-sm font-bold text-emerald-300">
                  合計 ¥{(project.expenses ?? []).reduce((s, e) => s + e.amount, 0).toLocaleString()}
                </p>
              )}
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              {role === "ADMIN" ? "部品代などを都度記録。引き継いでも残ります" : "立て替えた部品代などを記録してください（自分の記録のみ表示）"}
            </p>
            {(project.expenses ?? []).length > 0 && (
              <div className="mt-2.5 divide-y divide-gray-700/60">
                {(project.expenses ?? []).map((e) => (
                  <div key={e.id} className="flex items-center gap-2 py-1.5">
                    <span className="text-sm text-gray-200 truncate flex-1 min-w-0">{e.label}</span>
                    <span className="text-sm text-gray-100 font-medium shrink-0">¥{e.amount.toLocaleString()}</span>
                    <span className="text-[10px] text-gray-500 shrink-0">
                      {new Date(e.createdAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}
                      {role === "ADMIN" ? `・${e.user.name}` : ""}
                    </span>
                    {(role === "ADMIN" || e.userId === userId) && (
                      <button onClick={() => deleteExpense(e.id)} title="削除"
                        className="text-gray-600 hover:text-red-400 text-xs shrink-0 px-1">🗑</button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2 mt-2.5">
              <input
                type="text"
                value={expLabel}
                onChange={(e) => setExpLabel(e.target.value)}
                placeholder="内容（例: エアコン部材）"
                className="flex-1 min-w-0 border border-gray-600 rounded-lg px-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <input
                type="text"
                inputMode="numeric"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="金額"
                className="w-24 border border-gray-600 rounded-lg px-2.5 py-1.5 text-sm text-gray-100 bg-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                onClick={addExpense}
                disabled={savingExp || !expLabel.trim() || !expAmount.trim()}
                className="bg-emerald-700 text-white text-sm rounded-lg px-3 py-1.5 hover:bg-emerald-600 disabled:opacity-40 transition shrink-0"
              >
                {savingExp ? "…" : "追加"}
              </button>
            </div>
          </div>
        )}

        {/* 急ぎの電話（チャット上） */}
        {role === "PARTNER" && project.createdBy.phone && (
          <div className="mt-4 flex items-center justify-between bg-gray-800 border border-gray-700 rounded-xl px-4 py-3">
            <div>
              <p className="text-xs text-gray-500">通常の連絡はチャットをご利用ください</p>
              <p className="text-xs text-gray-400 mt-0.5">緊急の場合のみ電話でご連絡ください</p>
            </div>
            <a
              href={`tel:${project.createdBy.phone.replace(/[^0-9+]/g, "")}`}
              className="shrink-0 ml-3 inline-flex items-center gap-1.5 bg-gray-700 border border-gray-600 text-gray-500 text-xs font-medium px-3 py-2 rounded-lg hover:bg-gray-600 transition"
            >
              📞 急ぎの確認
            </a>
          </div>
        )}

        {/* 📝 メモ（各自専用・相手には非公開）。管理者は全案件、協力会社は担当案件で表示 */}
        {(role === "ADMIN" || (role === "PARTNER" && isAssigned)) && (
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-5 mt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-gray-100">📝 メモ</h3>
              {memoSaved && <span className="text-xs text-green-400">✓ 保存しました</span>}
            </div>
            <textarea
              value={memoInput}
              onChange={(e) => { setMemoInput(e.target.value); setMemoSaved(false); }}
              onBlur={saveMemo}
              rows={5}
              placeholder={role === "PARTNER"
                ? "この案件のメモ（作業内容・気づいたことなど）\n※自分用。管理者には表示されません"
                : "この案件のメモ（作業内容・連絡事項・気づいたことなど）\n※自分用。協力会社には表示されません"}
              className="w-full border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 bg-gray-700 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
            />
            <div className="flex justify-end mt-2">
              <button
                onClick={saveMemo}
                disabled={savingMemo}
                className="text-xs bg-blue-600 text-white rounded-lg px-4 py-1.5 hover:bg-blue-700 disabled:opacity-50 transition"
              >
                {savingMemo ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        )}

        {/* コメント（自社案件は相談相手がいないので非表示） */}
        {!isSelfJob && (
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-5 mt-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-100">💬 相談・確認チャット</h3>
            <div className="flex items-center gap-2">
              {lastUpdated && (
                <span className="text-xs text-gray-500">
                  {lastUpdated.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" })} 更新
                </span>
              )}
              <button
                onClick={() => fetchProject(true)}
                disabled={refreshing}
                className="text-gray-500 hover:text-blue-400 transition disabled:opacity-40 text-sm"
                title="コメントを更新"
              >
                <span className={refreshing ? "animate-spin inline-block" : ""}>🔄</span>
              </button>
            </div>
          </div>
          {project.comments.length === 0 && (
            <div className="mb-3 rounded-xl bg-blue-900/40 border border-blue-800 px-4 py-3 space-y-1.5">
              <p className="text-xs font-semibold text-blue-300">💬 このチャットを活用してください</p>
              <p className="text-xs text-blue-400">質問・確認・連絡はここに残してください。</p>
              <ul className="text-xs text-blue-400 space-y-0.5 pl-3 list-disc">
                {role === "PARTNER" ? (
                  <>
                    <li>作業日の調整や遅延の連絡</li>
                    <li>現場で気になった点の共有</li>
                    <li>作業前後の確認・質問</li>
                  </>
                ) : (
                  <>
                    <li>協力会社への追加指示や変更連絡</li>
                    <li>見積・日程に関する確認</li>
                    <li>現場状況のヒアリング</li>
                  </>
                )}
              </ul>
            </div>
          )}
          {project.comments.length > 0 && (
            <div className="space-y-3 mb-4">
              {project.comments.map((c) => {
                const isAdmin = c.author.role === "ADMIN";
                const isMine = c.authorId === userId;
                const displayName = c.author.companyName || c.author.name;
                const avatarSrc = c.author.avatarUrl
                  ? (c.author.avatarUrl.startsWith("http") ? c.author.avatarUrl : `/uploads/${c.author.avatarUrl}`)
                  : null;
                return (
                  <div key={c.id} className={`flex gap-2 items-end ${isAdmin ? "flex-row" : "flex-row-reverse"}`}>
                    {/* アバター（自分以外で電話番号があればタップで発信） */}
                    {(() => {
                      const tel = !isMine ? c.author.phone?.replace(/[^0-9+]/g, "") : "";
                      const avatar = avatarSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarSrc} alt={displayName} className="w-8 h-8 rounded-full object-cover border border-gray-700" />
                      ) : (
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border ${isAdmin ? "bg-blue-900/50 text-blue-400 border-blue-700" : "bg-gray-700 text-gray-300 border-gray-700"}`}>
                          {displayName[0]?.toUpperCase()}
                        </div>
                      );
                      return tel ? (
                        <a href={`tel:${tel}`} className="relative shrink-0 block active:scale-95 transition" title={`${displayName}に電話（${c.author.phone}）`}>
                          {avatar}
                          <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-green-600 border border-gray-800 flex items-center justify-center text-[8px] leading-none">📞</span>
                        </a>
                      ) : (
                        <div className="shrink-0">{avatar}</div>
                      );
                    })()}
                    <div className={`flex flex-col max-w-[75%] ${isAdmin ? "items-start" : "items-end"}`}>
                      <div className={`rounded-xl px-3 py-2 text-sm ${
                        isAdmin
                          ? "bg-blue-900/40 text-gray-100 rounded-tl-none"
                          : "bg-gray-700 text-gray-100 rounded-tr-none"
                      }`}>
                        <p className="whitespace-pre-wrap break-words">{renderWithLinks(c.content)}</p>
                      </div>
                      {/* リアクション */}
                      <div className={`flex flex-wrap items-center gap-1 mt-1 px-1 relative ${isAdmin ? "flex-row" : "flex-row-reverse"}`}>
                        {Object.entries(
                          c.reactions.reduce<Record<string, string[]>>((acc, r) => {
                            acc[r.emoji] = acc[r.emoji] ? [...acc[r.emoji], r.userId] : [r.userId];
                            return acc;
                          }, {})
                        ).map(([emoji, users]) => (
                          <button
                            key={emoji}
                            onClick={() => toggleReaction(c.id, emoji)}
                            className={`flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border transition ${
                              users.includes(userId ?? "")
                                ? "bg-blue-900/50 border-blue-700 text-blue-300"
                                : "bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700/40"
                            }`}
                          >
                            {emoji} <span>{users.length}</span>
                          </button>
                        ))}
                        <button
                          onClick={() => setReactionPickerId(reactionPickerId === c.id ? null : c.id)}
                          className="text-xs text-gray-500 hover:text-gray-400 px-1 transition"
                        >＋</button>
                        {reactionPickerId === c.id && (
                          <div className={`absolute bottom-7 z-10 bg-gray-800 border border-gray-700 rounded-xl shadow-lg px-2 py-1.5 flex gap-1 ${isAdmin ? "left-0" : "right-0"}`}>
                            {REACTION_EMOJIS.map((e) => (
                              <button key={e} onClick={() => toggleReaction(c.id, e)} className="text-xl hover:scale-125 transition-transform">
                                {e}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={`flex items-center gap-2 mt-0.5 px-1 ${isAdmin ? "flex-row" : "flex-row-reverse"}`}>
                        <p className="text-xs text-gray-500">
                          {displayName} · {new Date(c.createdAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {isMine && c.readAt && (
                          <span className="text-xs text-blue-400">既読</span>
                        )}
                        {isMine && (
                          <button
                            onClick={() => deleteComment(c.id)}
                            disabled={deletingCommentId === c.id}
                            className="text-xs text-gray-500 hover:text-red-400 transition disabled:opacity-40"
                            title="送信取消"
                          >
                            {deletingCommentId === c.id ? "…" : "取消"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex gap-2">
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              rows={2}
              placeholder="コメントを入力…"
              className="flex-1 border border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <button
              onClick={sendComment}
              disabled={sendingComment || !commentText.trim()}
              className="bg-blue-600 text-white text-sm px-4 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition self-end"
            >
              送信
            </button>
          </div>
        </div>
        )}

        </div>

        <div className="min-w-0 lg:col-start-1">
        {/* 活動ログ */}
        {project.activityLogs.length > 0 && (
          <div className="mt-4">
            <button
              onClick={() => setShowLog(!showLog)}
              className="w-full flex items-center justify-between px-4 py-3 bg-gray-800 rounded-xl text-sm text-gray-500 hover:bg-gray-700 transition"
            >
              <span>🕐 活動履歴 ({project.activityLogs.length}件)</span>
              <span>{showLog ? "▲ 閉じる" : "▼ 表示する"}</span>
            </button>
            {showLog && (
              <div className="mt-2 bg-gray-800 rounded-xl border border-gray-700 divide-y divide-gray-700">
                {project.activityLogs.map((log) => {
                  const actionLabel: Record<string, string> = {
                    CREATED: "依頼作成",
                    STATUS_CHANGED: "ステータス変更",
                    INSPECTION: "完了報告",
                    QUOTE_SUBMITTED: "見積提出",
                    QUOTE_APPROVED: "見積承認",
                    QUOTE_REJECTED: "見積却下",
                    COMMENT: "コメント",
                    ASSIGNED: "担当者設定",
                    CONTACT_ATTEMPT: "連絡記録",
                    HOLD: "保留",
                    HOLD_RELEASED: "保留解除",
                    HANDOVER: "引き継ぎ",
                  };
                  return (
                    <div key={log.id} className="px-4 py-3 flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-gray-200">
                          {actionLabel[log.action] || log.action}
                        </p>
                        {log.detail && (
                          <p className="text-xs text-gray-400 mt-0.5">{log.detail}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs text-gray-500">
                          {new Date(log.createdAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {log.user && (
                          <p className="text-xs text-gray-500">{log.user.name}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        </div>
        </div>
      </main>
    </div>
  );
}

// ── 完了報告の差分表示（文字単位のLCS）──
type DiffSeg = { t: "eq" | "del" | "ins"; s: string };
function diffChars(oldStr: string, newStr: string): DiffSeg[] {
  const a = Array.from(oldStr), b = Array.from(newStr);
  const n = a.length, m = b.length;
  // 巨大テキストは全置換扱い（計算量ガード）
  if (n * m > 400000) return [{ t: "del", s: oldStr }, { t: "ins", s: newStr }];
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffSeg[] = [];
  const push = (t: DiffSeg["t"], ch: string) => {
    const last = out[out.length - 1];
    if (last && last.t === t) last.s += ch; else out.push({ t, s: ch });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("eq", a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push("del", a[i]); i++; }
    else { push("ins", b[j]); j++; }
  }
  while (i < n) { push("del", a[i]); i++; }
  while (j < m) { push("ins", b[j]); j++; }
  return out;
}

function ReportDiff({ original, edited }: { original: string; edited: string }) {
  const segs = diffChars(original, edited);
  return (
    <p className="text-sm whitespace-pre-wrap bg-gray-700/40 rounded-lg p-3 leading-relaxed">
      {segs.map((seg, i) =>
        seg.t === "eq" ? (
          <span key={i} className="text-gray-200">{seg.s}</span>
        ) : seg.t === "del" ? (
          <span key={i} className="text-red-400/70 line-through decoration-red-500/70">{seg.s}</span>
        ) : (
          <span key={i} className="text-emerald-300 bg-emerald-900/30 rounded-sm">{seg.s}</span>
        )
      )}
    </p>
  );
}
