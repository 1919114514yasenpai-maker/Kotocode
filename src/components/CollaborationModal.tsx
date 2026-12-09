import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Link2, Lock, Radio, Users, WifiOff, X } from 'lucide-react';
import type { P2PStatusSnapshot } from '../core/p2pProvider';

interface CollaborationModalProps {
  open: boolean;
  onClose: () => void;
  status: P2PStatusSnapshot;
  userName: string;
  onUpdateUserName: (name: string) => void;
  onJoinRoom: (roomId: string, password?: string) => void;
  onLeaveRoom: () => void;
}

function generateRoomSlug(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
    if (i === 3) out += '-';
  }
  return out;
}

export const CollaborationModal: React.FC<CollaborationModalProps> = ({
  open,
  onClose,
  status,
  userName,
  onUpdateUserName,
  onJoinRoom,
  onLeaveRoom,
}) => {
  const [roomInput, setRoomInput] = useState(status.roomId || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockPasswordInput, setUnlockPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState(userName);
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNameInput(userName);
      if (status.roomId) setRoomInput(status.roomId);
      setUnlockPasswordInput('');
    }
  }, [open, status.roomId, userName]);

  if (!open) return null;

  const shareUrl = status.roomId
    ? `${window.location.origin}/?room=${encodeURIComponent(status.roomId)}`
    : '';

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = roomInput.trim();
    if (!clean) {
      setFormError('ルームIDを入力するか、新規ルームを作成してください。');
      return;
    }
    setFormError(null);
    onUpdateUserName(nameInput.trim() || 'User');
    onJoinRoom(clean, passwordInput);
  };

  const handleCreateNewRoom = () => {
    const slug = generateRoomSlug();
    setRoomInput(slug);
    setFormError(null);
    onUpdateUserName(nameInput.trim() || 'User');
    onJoinRoom(slug, passwordInput);
  };

  const handleUnlockRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!status.roomId) return;
    onUpdateUserName(nameInput.trim() || 'User');
    onJoinRoom(status.roomId, unlockPasswordInput);
  };

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="p2p-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-blue-500" aria-hidden="true" />
            <h2 id="p2p-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              リアルタイム P2P 共同編集
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="共同編集パネルを閉じる"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80dvh] overflow-y-auto">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            同じルームIDに参加すると、WebRTC DataChannel 経由でファイル構成・コード・カーソル位置が端末間で直接P2P同期されます。パスワードを設定すると入室時に認証が必要になります。
          </p>

          {/* Display Name */}
          <div>
            <label
              htmlFor="p2p-username-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              あなたの表示名
            </label>
            <div className="flex gap-2">
              <input
                id="p2p-username-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => onUpdateUserName(nameInput.trim() || 'User')}
                placeholder="例: Tanaka"
                className="flex-1 min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Password Prompt when joining a locked room */}
          {status.roomId && status.passwordRequired ? (
            <form
              onSubmit={handleUnlockRoom}
              className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
                  <span className="font-mono">{status.roomId}</span>
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[34px]"
                >
                  キャンセル
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                このルームはパスワードで保護されています。入室パスワードを入力してください。
              </p>
              <div>
                <label
                  htmlFor="p2p-unlock-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  ルームパスワード
                </label>
                <input
                  id="p2p-unlock-password"
                  type="password"
                  autoFocus
                  value={unlockPasswordInput}
                  onChange={(e) => setUnlockPasswordInput(e.target.value)}
                  placeholder="パスワードを入力..."
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              {status.passwordError && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {status.passwordError}
                </p>
              )}
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
              >
                パスワードで入室
              </button>
            </form>
          ) : status.roomId ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {status.connectionState === 'connected' ? (
                    <Radio className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <WifiOff className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono truncate">
                    {status.roomId}
                  </span>
                  {status.hasPassword && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      パスワード保護
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 min-h-[36px] shrink-0"
                >
                  退出する
                </button>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400">
                状態:{' '}
                {status.connectionState === 'connected'
                  ? 'シグナリング接続済み · ピアとP2P通信可能'
                  : status.connectionState === 'signaling'
                    ? '接続中...'
                    : 'オフライン（ローカル編集を継続中）'}
              </div>

              {status.lastError && (
                <p className="text-xs text-amber-600 dark:text-amber-400">{status.lastError}</p>
              )}

              <div className="pt-1">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  招待リンク（別端末やメンバーへ共有）
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131820] text-xs font-mono text-slate-600 dark:text-slate-300">
                    <Link2 className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate">{shareUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyShareUrl()}
                    className="min-h-[40px] px-3.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'コピー済み' : 'コピー'}
                  </button>
                </div>
              </div>

              {/* Connected Peers */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  接続中のピア ({status.peers.length})
                </div>
                {status.peers.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    他のメンバーが同じルームリンクを開くと自動的に P2P 接続されます。
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {status.peers.map((peer) => (
                      <li
                        key={peer.peerId}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#131820] border border-slate-200/80 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: peer.color }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {peer.name}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          {peer.transport === 'webrtc' ? 'WebRTC P2P' : '同期中 (Relay)'}
                          {peer.activeFile ? ` · ${peer.activeFile}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleJoin} className="space-y-3">
              <div>
                <label
                  htmlFor="p2p-room-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  ルームID
                </label>
                <input
                  id="p2p-room-input"
                  type="text"
                  value={roomInput}
                  onChange={(e) => {
                    setRoomInput(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="例: team-alpha"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="p2p-password-input"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  ルームパスワード（任意 · 空欄で公開ルーム）
                </label>
                <div className="relative flex items-center">
                  <input
                    id="p2p-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="パスワードを設定する場合のみ入力"
                    className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                    className="absolute right-2 p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
              )}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  ルームに参加
                </button>
                <button
                  type="button"
                  onClick={handleCreateNewRoom}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  新しいルームを発行
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

