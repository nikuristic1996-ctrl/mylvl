import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CpButton } from "../components/cp/ui";
import type { AccountDeletion, DeletionAccount, DeletionResult } from "./accountDeletion.ts";
import type { AccountAccess } from "../platform/types.ts";
import { nativeText } from "./copy.ts";

/** Explains, asks for the password and a typed word, then deletes. Nothing is preselected and there is no shortcut. */
export function AccountDeletionCard({ access, deletion, onDeleted }: { access: AccountAccess; deletion: AccountDeletion; onDeleted: () => void }) {
  const [account, setAccount] = useState<DeletionAccount | null>(null);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<DeletionResult, "deleted"> | null>(null);
  const close = () => { setAccount(null); setPassword(""); setWord(""); setProblem(null); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!account || busy) return;
    setBusy(true);
    setProblem(null);
    const result = await deletion.remove(access, account.userId, account.needsPassword ? password : null).catch(() => "failed" as const);
    setPassword("");
    setBusy(false);
    if (result === "deleted") onDeleted(); else setProblem(result);
  };
  const signInFirst = account !== null && !account.needsPassword && !account.recent;
  return (
    <section className="cp-card settings-group" aria-labelledby="native-delete-title" data-testid="native-account-deletion">
      <div className="settings-card-head">
        <span className="settings-icon is-coral" aria-hidden="true"><Trash2 size={18} /></span>
        <h3 id="native-delete-title">{nativeText("deleteTitle")}</h3>
      </div>
      {!account ? (
        <>
          <p className="settings-note">{nativeText("deleteShort")}</p>
          <CpButton variant="secondary" size="sm" onClick={() => void deletion.account(access).then(setAccount)}>{nativeText("deleteOpen")}</CpButton>
        </>
      ) : (
        <form className="native-delete-form" onSubmit={(event) => void submit(event)}>
          <p className="settings-note"><b>{account.email}</b></p>
          <p className="settings-note">{nativeText("deleteWhat")}</p>
          <ul className="settings-note">{nativeText("deleteList").split("|").map((entry) => <li key={entry}>{entry}</li>)}</ul>
          <p className="settings-note">{nativeText("deleteKept")}</p>
          {signInFirst ? <p className="garmin-error" role="alert">{nativeText("delete_sign_in_again")}</p> : (
            <>
              {account.needsPassword && <label className="field-label">{nativeText("deletePassword")}
                <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>}
              <label className="field-label">{nativeText("deleteConfirm", { word: nativeText("deleteWord") })}
                <input type="text" autoComplete="off" autoCapitalize="characters" required value={word} onChange={(event) => setWord(event.target.value)} /></label>
            </>
          )}
          {problem && <p className="garmin-error" role="alert">{nativeText(`delete_${problem}`)}</p>}
          <div className="native-health-actions">
            <CpButton variant="secondary" size="sm" disabled={busy} onClick={close}>{nativeText("deleteCancel")}</CpButton>
            {!signInFirst && <CpButton variant="danger" size="sm" type="submit" loading={busy}
              disabled={busy || word.trim().toUpperCase() !== nativeText("deleteWord") || (account.needsPassword && !password)}>{nativeText("deleteNow")}</CpButton>}
          </div>
        </form>
      )}
    </section>
  );
}
