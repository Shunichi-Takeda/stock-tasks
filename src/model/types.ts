import type { DuePrecision, WeekLayout } from './dates';
/** Stock の内部 API が返すタスク（snake_case のまま受ける）。 */
export interface StockTask {
  id: number;
  company_id?: number;
  stock_id: number | null;
  title: string;
  comment: string | null;
  status: 'open' | 'close';
  deadline: string | null; // YYYY-MM-DD
  deadline_time: string | null;
  deadline_time_zone?: string | null;
  requester_id: number | null;
  owners: { id: number }[];
  is_stared: boolean;
  closed_at: string | null;
  created_at?: string;
  updated_at?: string;
  task_repeat_group_id?: number | null;
  repeat_type?: string | null;
  stock?: { id: number; group_id: number; title: string } | null;
}

/** 拡張が足す項目。Stock のタスクの備考の末尾に1行で持つ（meta.ts）。 */
export interface TaskMeta {
  /** 独自ステータスの id。無ければ Stock の open / close から決める。 */
  status?: string;
  /** 開始日 YYYY-MM-DD */
  start?: string;
  /** 予定工数（h） */
  est?: number;
  /** 実績工数（h）。v0.1.4 で画面から外した。備考に残っている値は消さずに持ち回すだけ */
  act?: number;
  /** 優先度の id */
  prio?: string;
  /** カテゴリの id（複数可） */
  cats?: string[];
  /** 列の中での並び順。小さいほど上。無いものは並び順のあるものの下に、期限の近い順で並ぶ */
  rank?: number;
  /** プロジェクトの id */
  proj?: string;
  /** 関連するグループメッセージ（チャットグループ）の id。ノートに付いていないタスクから、やり取りの場所を開くため */
  chat?: number;
  /** 関連するメッセージそのもの（chat の中の1件）の id と、表示用の書き出し */
  chatMsg?: number;
  chatText?: string;
  /** メッセージの「タスク化」から作ったタスク。作成・完了の知らせは Stock 本体がそのメッセージグループに出すので、拡張からは送らない */
  chatNative?: boolean;
  /** 親タスクの id（親子は1段まで。子を持つタスクは子になれない） */
  parent?: number;
  /** 期限日の粗さ。w＝その週のうち、m＝その月のうち（期限日には、その期間の最後の日を入れる）。無ければ、その日 */
  due?: DuePrecision;
  /** 取り込み元のキー（例: NAREKAN_DEV-123、PROJ-45） */
  src?: string;
  /** 割り当てた部署の id（Stock の部署）。その部署の人には、自分のタスクとしても出す */
  dept?: number;
}

/** 画面で扱うタスク。Stock のタスクに、備考から取り出した拡張項目を重ねたもの。 */
export interface Task {
  id: number;
  title: string;
  /** 拡張項目の行を除いた備考 */
  note: string;
  stockStatus: 'open' | 'close';
  /** 表示上のステータス id（必ず config.statuses のどれか） */
  status: string;
  deadline: string | null;
  deadlineTime: string | null;
  requesterId: number | null;
  ownerIds: number[];
  starred: boolean;
  closedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  stockId: number | null;
  stockTitle: string | null;
  groupId: number | null;
  repeating: boolean;
  /** プロジェクトの id。明示が無くても、取り込み元のキーがプロジェクトのキーで始まればそのプロジェクト。無ければ null */
  project: string | null;
  meta: TaskMeta;
}

export interface StatusDef {
  id: string;
  name: string;
  color: string;
  /** true のステータスに入れると、Stock 側のタスクを完了にする */
  closed: boolean;
}

export interface OptionDef {
  id: string;
  name: string;
  color: string;
}

export interface ProjectDef extends OptionDef {
  /** 課題キーの頭（例: STOCK_DEV）。取り込み元のキーがこれで始まるタスクは、このプロジェクトに入る */
  key?: string;
}

/** ステータス・優先度・カテゴリの一式。プロジェクトごとに1つ持つ（プロジェクトなしのタスクは共通の一式を使う）。 */
export interface Scheme {
  statuses: StatusDef[];
  priorities: OptionDef[];
  categories: OptionDef[];
  /** 担当者などの選択肢で、優先して出す部署の id（上から順）。空・無しなら部署で分けない */
  depts?: number[];
  /** カレンダーの週の並びの初期値。無ければ月曜始まり。各自が画面で選び直せる */
  cal?: WeekLayout;
  /** 旧設定（v0.1.4 より前）。false なら、ノートに知らせない。notifyNote があればそちらを使う */
  post?: boolean;
  /** ノートのメッセージへの知らせ。無ければ all（post が false なら off） */
  notifyNote?: NotifyMode;
  /** タスクに付けたメッセージへの知らせ。無ければ close（作成・完了時のみ） */
  notifyChat?: NotifyMode;
}

/** 知らせの範囲。off＝知らせない、close＝完了時のみ（メッセージは作成・完了時のみ）、all＝状態の変更すべて */
export type NotifyMode = 'off' | 'close' | 'all';
export const isNotifyMode = (v: unknown): v is NotifyMode => v === 'off' || v === 'close' || v === 'all';

/** 拡張項目を使うかどうか（チーム全体で共通）。 */
export interface Fields {
  start: boolean;
  est: boolean;
  prio: boolean;
  cats: boolean;
}

/**
 * チームで共有する設定。Stock の中の完了済みタスクに分けて保存する（store.ts）。
 * - 全体用の1件: projects・fields・base
 * - プロジェクトごとに1件: schemes[プロジェクトの id]
 */
export interface Config {
  version: 2;
  projects: ProjectDef[];
  fields: Fields;
  /** プロジェクトなしのタスクが使う一式。新しいプロジェクトの初期値にもなる */
  base: Scheme;
  /** プロジェクトの id → 一式。無いプロジェクトは base を使う */
  schemes: Record<string, Scheme>;
}

export interface Member {
  id: number;
  name: string;
  avatarUrl: string | null;
  /** Stock の部署の id。部署に入っていない人は null */
  deptId?: number | null;
}

export interface Department {
  id: number;
  name: string;
}

export interface Folder {
  id: number;
  name: string;
}

export const ALL_FIELDS: Fields = { start: true, est: true, prio: true, cats: true };

export const DEFAULT_CONFIG: Config = {
  version: 2,
  projects: [],
  fields: ALL_FIELDS,
  base: {
    // Backlog の初期ステータスと同じ並び・色
    statuses: [
      { id: 'open', name: '未対応', color: '#ed8077', closed: false },
      { id: 'doing', name: '処理中', color: '#4488c5', closed: false },
      { id: 'resolved', name: '処理済み', color: '#5eb5a6', closed: false },
      { id: 'closed', name: '完了', color: '#b0be3c', closed: true },
    ],
    priorities: [
      { id: 'high', name: '高', color: '#ef473a' },
      { id: 'mid', name: '中', color: '#387ef5' },
      { id: 'low', name: '低', color: '#5bc87b' },
    ],
    categories: [],
  },
  schemes: {},
};
