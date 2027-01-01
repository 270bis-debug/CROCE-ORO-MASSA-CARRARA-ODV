import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Heart,
  MessageSquare,
  Send,
  CornerDownRight,
  Trash2,
  Shield,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  AtSign,
  Users
} from 'lucide-react';
import { ComunicazioneBacheca, CommentoBacheca } from '../../types/adminTypes';
import { soundEngine } from '../../services/soundEngine';
import { formatDateTimeItaly } from '../../utils/italianTime';
import {
  AccountMenzione,
  TokenMenzioneAttivo,
  costruisciListaAccountMenzionabili,
  estraiMenzioniDalTesto,
  estraiTokenMenzioneAttivo,
  filtraAccountMenzionabili,
  inserisciMenzioneNelTesto,
  segmentaTestoConMenzioni
} from '../../utils/bachecaMenzioni';
import {
  IMPOSTAZIONI_MACRO_EVENT,
  getRegoleBachecaInterazioni,
  RegoleBachecaInterazioni
} from '../../utils/impostazioniMacroCategorieStore';

export interface BachecaInteractionMeta {
  actionType: 'comment' | 'like_post' | 'unlike_post' | 'like_comment' | 'unlike_comment';
  commentId?: string;
  parentCommentId?: string;
  parentAutoreNome?: string;
  parentAutoreId?: string;
  autoreNome: string;
  autoreRuolo?: string;
  testo?: string;
  dataOra: string;
}

export interface NotificaCommentoBachecaPayload {
  destinatariNomi: string[];
  destinatariIds: string[];
  testoCommento: string;
  autoreCommentoId?: string;
  sottoTipo?: 'commento' | 'menzione' | 'menzione_tutti' | 'risposta';
  menzioniIds?: string[];
  menzioniNomi?: string[];
  taggaTutti?: boolean;
  rispostaAAutoreId?: string;
  rispostaAAutoreNome?: string;
  sezioneTargetId?: string;
}

export interface NotificaLikePostBachecaPayload {
  destinatariNomi: string[];
  destinatariIds: string[];
  autoreLikeId?: string;
  autoreLikeNome: string;
}

interface CommentiBachecaPostProps {
  post: ComunicazioneBacheca;
  currentUserId?: string;
  currentUserName: string;
  currentUserRuolo?: string;
  isAdmin: boolean;
  isPresidente: boolean;
  volontari?: Array<Record<string, any>>;
  onAggiornaPost: (
    postAggiornato: ComunicazioneBacheca,
    notificaCommento?: NotificaCommentoBachecaPayload,
    interactionMeta?: BachecaInteractionMeta,
    notificaLikePost?: NotificaLikePostBachecaPayload
  ) => void;
  mostraCommentiIniziali?: boolean;
}

export const CommentiBachecaPost: React.FC<CommentiBachecaPostProps> = ({
  post,
  currentUserId,
  currentUserName,
  currentUserRuolo = 'Volontario',
  isAdmin,
  isPresidente,
  volontari = [],
  onAggiornaPost,
  mostraCommentiIniziali = true
}) => {
  const [aperto, setAperto] = useState(mostraCommentiIniziali);
  const [nuovoCommento, setNuovoCommento] = useState('');
  const [nomePersonalizzato, setNomePersonalizzato] = useState(currentUserName || '');
  const [mostraModificaNome, setMostraModificaNome] = useState(false);

  useEffect(() => {
    if (currentUserName && !mostraModificaNome) {
      setNomePersonalizzato(currentUserName);
    }
  }, [currentUserName, mostraModificaNome]);

  const [regole, setRegole] = useState<RegoleBachecaInterazioni>(() => getRegoleBachecaInterazioni());
  useEffect(() => {
    const syncRegole = () => setRegole(getRegoleBachecaInterazioni());
    window.addEventListener(IMPOSTAZIONI_MACRO_EVENT, syncRegole);
    return () => window.removeEventListener(IMPOSTAZIONI_MACRO_EVENT, syncRegole);
  }, []);

  const [feedbackInviato, setFeedbackInviato] = useState<string | null>(null);
  const [rispostaAId, setRispostaAId] = useState<string | null>(null);
  const [rispostaANome, setRispostaANome] = useState<string | null>(null);
  const [rispostaAAutoreId, setRispostaAAutoreId] = useState<string | null>(null);
  const [testoRisposta, setTestoRisposta] = useState('');
  const [commentoDaEliminareId, setCommentoDaEliminareId] = useState<string | null>(null);

  // Stato autocompletamento menzioni "@" (condiviso tra commento principale e risposta annidata)
  const mainTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mentionTarget, setMentionTarget] = useState<'main' | 'reply' | null>(null);
  const [mentionToken, setMentionToken] = useState<TokenMenzioneAttivo | null>(null);
  const [mentionHighlightIdx, setMentionHighlightIdx] = useState(0);

  const accountMenzionabili = useMemo(
    () =>
      costruisciListaAccountMenzionabili(volontari, {
        includiTutti: regole.tagTutti,
      }),
    [volontari, regole.tagTutti]
  );

  // Lista solo account reali (per parsing e colorazione anche di vecchi commenti)
  const accountReali = useMemo(
    () => costruisciListaAccountMenzionabili(volontari, { includiTutti: false }),
    [volontari]
  );

  const candidatiFiltrati = useMemo(() => {
    if (!mentionTarget || !mentionToken) return [];
    const base = regole.tagAccount
      ? accountMenzionabili
      : regole.tagTutti
      ? accountMenzionabili.filter((a) => a.isTutti)
      : [];
    return filtraAccountMenzionabili(base, mentionToken.query);
  }, [mentionTarget, mentionToken, accountMenzionabili, regole.tagAccount, regole.tagTutti]);

  const chiudiMenuMenzioni = () => {
    setMentionTarget(null);
    setMentionToken(null);
    setMentionHighlightIdx(0);
  };

  const aggiornaMenuMenzioni = (
    target: 'main' | 'reply',
    valore: string,
    cursorPos: number
  ) => {
    if (!regole.tagAccount && !regole.tagTutti) {
      chiudiMenuMenzioni();
      return;
    }
    const token = estraiTokenMenzioneAttivo(valore, cursorPos);
    if (!token) {
      if (mentionTarget === target) chiudiMenuMenzioni();
      return;
    }
    setMentionTarget(target);
    setMentionToken(token);
    setMentionHighlightIdx(0);
  };

  const applicaSelezioneMenzione = (target: 'main' | 'reply', account: AccountMenzione) => {
    if (!mentionToken) return;
    const testoAttuale = target === 'reply' ? testoRisposta : nuovoCommento;
    const { testo, cursorPos } = inserisciMenzioneNelTesto(
      testoAttuale,
      mentionToken,
      account.isTutti ? 'tutti' : account.nomeCompleto
    );
    if (target === 'reply') {
      setTestoRisposta(testo);
    } else {
      setNuovoCommento(testo);
    }
    chiudiMenuMenzioni();
    window.requestAnimationFrame(() => {
      const el = target === 'reply' ? replyTextareaRef.current : mainTextareaRef.current;
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(cursorPos, cursorPos);
        } catch {}
      }
    });
  };

  const handleMentionKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    target: 'main' | 'reply',
    onSubmit: () => void
  ) => {
    const menuApertoQui = mentionTarget === target && mentionToken !== null && candidatiFiltrati.length > 0;
    if (menuApertoQui) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionHighlightIdx((prev) => (prev + 1) % candidatiFiltrati.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionHighlightIdx((prev) => (prev - 1 + candidatiFiltrati.length) % candidatiFiltrati.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const scelto = candidatiFiltrati[mentionHighlightIdx] || candidatiFiltrati[0];
        if (scelto) applicaSelezioneMenzione(target, scelto);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        chiudiMenuMenzioni();
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };

  const renderMenuMenzioni = (target: 'main' | 'reply') => {
    if (mentionTarget !== target || !mentionToken) return null;
    if (!regole.tagAccount && !regole.tagTutti) return null;

    return (
      <div
        className="mt-1.5 rounded-xl bg-slate-900 border border-violet-500/70 shadow-2xl overflow-hidden z-40"
        role="listbox"
        aria-label="Account da taggare"
      >
        <div className="px-2.5 py-1.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <span className="flex items-center gap-1 font-bold text-violet-300">
            <AtSign className="w-3 h-3" />
            <span>
              Tagga account{mentionToken.query ? ` • "${mentionToken.query}"` : ''}
            </span>
          </span>
          <span className="text-[9.5px] text-slate-500">
            Scrivi di nuovo @ per tag multipli
          </span>
        </div>

        {candidatiFiltrati.length === 0 ? (
          <div className="px-3 py-2.5 text-[11px] text-slate-400">
            Nessun account trovato per «@{mentionToken.query}».
          </div>
        ) : (
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/70">
            {candidatiFiltrati.map((acc, idx) => {
              const attivo = idx === mentionHighlightIdx;
              return (
                <button
                  key={acc.id}
                  type="button"
                  role="option"
                  aria-selected={attivo}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applicaSelezioneMenzione(target, acc);
                  }}
                  onMouseEnter={() => setMentionHighlightIdx(idx)}
                  className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                    attivo ? 'bg-violet-600/30 text-white' : 'hover:bg-slate-800/80 text-slate-200'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-[10px] shrink-0 ${
                      acc.isTutti
                        ? 'bg-amber-500/25 border border-amber-400/60 text-amber-300'
                        : 'bg-violet-600/80 text-white'
                    }`}
                  >
                    {acc.isTutti ? <Users className="w-3.5 h-3.5" /> : acc.nomeCompleto.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-xs font-bold truncate ${
                          acc.isTutti ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        @{acc.nomeCompleto}
                      </span>
                      {acc.matricola && !acc.isTutti && (
                        <span className="text-[9.5px] font-mono text-slate-400">
                          {acc.matricola}
                        </span>
                      )}
                    </div>
                    {acc.ruolo && (
                      <p className="text-[10px] text-slate-400 truncate">{acc.ruolo}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderTestoConMenzioni = (testo: string) => {
    const segmenti = segmentaTestoConMenzioni(testo, accountReali);
    return segmenti.map((seg, i) => {
      if (seg.tipo === 'tutti') {
        return (
          <span
            key={i}
            className="inline-flex items-center px-1.5 py-0.2 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 font-bold"
          >
            {seg.testo}
          </span>
        );
      }
      if (seg.tipo === 'menzione') {
        return (
          <span
            key={i}
            className="inline-flex items-center px-1.5 py-0.2 rounded-md bg-violet-500/20 border border-violet-400/50 text-violet-200 font-bold"
          >
            {seg.testo}
          </span>
        );
      }
      return <React.Fragment key={i}>{seg.testo}</React.Fragment>;
    });
  };

  // Anteprima compatta dei tag rilevati durante la scrittura
  const anteprimaTagMain = useMemo(
    () =>
      estraiMenzioniDalTesto(nuovoCommento, accountReali, {
        consentiTagAccount: regole.tagAccount,
        consentiTagTutti: regole.tagTutti,
      }),
    [nuovoCommento, accountReali, regole.tagAccount, regole.tagTutti]
  );

  const anteprimaTagReply = useMemo(
    () =>
      estraiMenzioniDalTesto(testoRisposta, accountReali, {
        consentiTagAccount: regole.tagAccount,
        consentiTagTutti: regole.tagTutti,
      }),
    [testoRisposta, accountReali, regole.tagAccount, regole.tagTutti]
  );

  const renderChipsAnteprimaTag = (tag: ReturnType<typeof estraiMenzioniDalTesto>) => {
    if (!tag.taggaTutti && tag.menzionatiNomi.length === 0) return null;
    return (
      <div className="flex items-center gap-1.5 flex-wrap pt-1.5">
        {tag.taggaTutti && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-bold">
            <Users className="w-2.5 h-2.5" />
            @tutti (tutti gli account del post)
          </span>
        )}
        {tag.menzionatiNomi.map((nome) => (
          <span
            key={nome}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/50 text-violet-200 text-[10px] font-bold"
          >
            <AtSign className="w-2.5 h-2.5" />
            {nome}
          </span>
        ))}
      </div>
    );
  };

  // Normalizza array dei commenti e dei likes
  const commenti = post.commenti || [];
  const likesPost = post.likes || [];
  const postPiaciuto = likesPost.some(
    (u) => u === currentUserId || u.toLowerCase() === currentUserName.toLowerCase()
  );

  // 1. GESTIONE LIKE AL POST PRINCIPALE
  const handleToggleLikePost = () => {
    let nuoviLikes: string[];
    const userIdentifier = currentUserId || currentUserName;
    if (postPiaciuto) {
      nuoviLikes = likesPost.filter(
        (u) => u !== currentUserId && u.toLowerCase() !== currentUserName.toLowerCase()
      );
    } else {
      nuoviLikes = [...likesPost, userIdentifier];
      soundEngine.playStandardNotificationChime();
    }

    const postAggiornato: ComunicazioneBacheca = {
      ...post,
      likes: nuoviLikes
    };

    const nomeMittente = (currentUserName || 'Volontario').trim();
    const isSelfPost =
      (post.autoreId && currentUserId && post.autoreId === currentUserId) ||
      (post.autore && post.autore.trim().toLowerCase() === nomeMittente.toLowerCase());

    let notificaLikePost: NotificaLikePostBachecaPayload | undefined;
    if (!postPiaciuto && regole.notifAutoreCommentiLike && !isSelfPost) {
      const destIds = post.autoreId && post.autoreId !== currentUserId ? [post.autoreId] : [];
      const destNomi = post.autore && post.autore.trim().toLowerCase() !== nomeMittente.toLowerCase()
        ? [post.autore.trim()]
        : [];
      if (destIds.length > 0 || destNomi.length > 0) {
        notificaLikePost = {
          destinatariIds: destIds,
          destinatariNomi: destNomi,
          autoreLikeId: currentUserId,
          autoreLikeNome: nomeMittente,
        };
      }
    }

    onAggiornaPost(
      postAggiornato,
      undefined,
      {
        actionType: postPiaciuto ? 'unlike_post' : 'like_post',
        autoreNome: nomeMittente,
        autoreRuolo: currentUserRuolo,
        dataOra: formatDateTimeItaly(undefined, false),
      },
      notificaLikePost
    );
  };

  // 2. GESTIONE LIKE A UN SINGOLO COMMENTO
  const handleToggleLikeCommento = (commentoId: string) => {
    const userIdentifier = currentUserId || currentUserName;
    let wasLiked = false;
    const commentiAggiornati = commenti.map((c) => {
      if (c.id === commentoId) {
        const cLikes = c.likes || [];
        const giaPiaciuto = cLikes.some(
          (u) => u === currentUserId || u.toLowerCase() === currentUserName.toLowerCase()
        );
        wasLiked = giaPiaciuto;
        let nuoviLikesCommento: string[];
        if (giaPiaciuto) {
          nuoviLikesCommento = cLikes.filter(
            (u) => u !== currentUserId && u.toLowerCase() !== currentUserName.toLowerCase()
          );
        } else {
          nuoviLikesCommento = [...cLikes, userIdentifier];
          soundEngine.playStandardNotificationChime();
        }
        return {
          ...c,
          likes: nuoviLikesCommento
        };
      }
      return c;
    });

    onAggiornaPost(
      {
        ...post,
        commenti: commentiAggiornati
      },
      undefined,
      {
        actionType: wasLiked ? 'unlike_comment' : 'like_comment',
        commentId: commentoId,
        autoreNome: currentUserName || 'Volontario',
        autoreRuolo: currentUserRuolo,
        dataOra: formatDateTimeItaly(undefined, false),
      }
    );
  };

  // 3. INVIA NUOVO COMMENTO DIRETTO O RISPOSTA A COMMENTO
  const handleInviaCommento = (
    parentCommentoId?: string,
    parentAutoreNome?: string,
    parentAutoreId?: string
  ) => {
    const testoDaInviare = parentCommentoId ? testoRisposta.trim() : nuovoCommento.trim();
    if (!testoDaInviare) return;

    const dataOraStr = formatDateTimeItaly(undefined, false);

    let ruoloEffettivo = currentUserRuolo;
    if (isAdmin) ruoloEffettivo = 'Amministratore';
    else if (isPresidente) ruoloEffettivo = 'Presidente';

    const nomeAutoreEffettivo = (nomePersonalizzato.trim() || currentUserName || 'Volontario').trim();
    const nomeMittente = nomeAutoreEffettivo.toLowerCase();
    const idMittente = currentUserId;

    const menzioniEstratte = estraiMenzioniDalTesto(testoDaInviare, accountReali, {
      consentiTagAccount: regole.tagAccount,
      consentiTagTutti: regole.tagTutti,
    });

    const nuovoItem: CommentoBacheca = {
      id: `comm-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      postPadreId: post.id,
      rispostaACommentoId: parentCommentoId || undefined,
      rispostaANominativo: parentAutoreNome || undefined,
      rispostaAAutoreId: parentAutoreId || undefined,
      autoreId: currentUserId || `vol-${Date.now()}`,
      autoreNome: nomeAutoreEffettivo,
      autoreRuolo: ruoloEffettivo,
      testo: testoDaInviare,
      dataOra: dataOraStr,
      timestamp: Date.now(),
      likes: [],
      ...(menzioniEstratte.menzionatiIds.length > 0 ? { menzioniIds: menzioniEstratte.menzionatiIds } : {}),
      ...(menzioniEstratte.menzionatiNomi.length > 0 ? { menzioniNomi: menzioniEstratte.menzionatiNomi } : {}),
      ...(menzioniEstratte.taggaTutti ? { taggaTutti: true } : {}),
    };

    const commentiAggiornati = [...commenti, nuovoItem];

    // Calcolo destinatari deduplicato in base alle regole attive nelle Impostazioni Bacheca
    const destinatariNomiSet = new Set<string>();
    const destinatariIdsSet = new Set<string>();

    const aggiungiDestinatario = (id?: string, nome?: string) => {
      const cleanId = (id || '').trim();
      const cleanNome = (nome || '').trim();
      if (cleanId && idMittente && cleanId === idMittente) return;
      if (!cleanId && cleanNome && cleanNome.toLowerCase() === nomeMittente) return;
      if (cleanId && cleanId !== idMittente) destinatariIdsSet.add(cleanId);
      if (cleanNome && cleanNome.toLowerCase() !== nomeMittente) destinatariNomiSet.add(cleanNome);
    };

    // 1. Autore del post (nuovi commenti)
    if (regole.notifAutoreCommentiLike) {
      aggiungiDestinatario(post.autoreId, post.autore);
    }

    // 2. Autore del commento a cui si sta rispondendo
    if (regole.notifMenzioniRisposte && parentCommentoId) {
      aggiungiDestinatario(parentAutoreId, parentAutoreNome);
    }

    // 3. Account taggati singolarmente con "@Nome Cognome"
    if (regole.notifMenzioniRisposte && regole.tagAccount) {
      menzioniEstratte.menzionatiIds.forEach((id) => aggiungiDestinatario(id, undefined));
      menzioniEstratte.menzionatiNomi.forEach((n) => aggiungiDestinatario(undefined, n));
    }

    // 4. Determina il sottotipo più significativo della notifica
    const hasTagSingolo = regole.notifMenzioniRisposte && menzioniEstratte.menzionatiNomi.length > 0;
    const hasTagTutti = regole.notifMenzioniRisposte && regole.tagTutti && menzioniEstratte.taggaTutti;
    const sottoTipo: NotificaCommentoBachecaPayload['sottoTipo'] = hasTagTutti
      ? 'menzione_tutti'
      : hasTagSingolo
      ? 'menzione'
      : parentCommentoId
      ? 'risposta'
      : 'commento';

    const menzioniIdsPuliti = menzioniEstratte.menzionatiIds.filter((id) => id !== idMittente);
    const menzioniNomiPuliti = menzioniEstratte.menzionatiNomi.filter(
      (n) => n.trim().toLowerCase() !== nomeMittente
    );

    const hasNotifica =
      destinatariIdsSet.size > 0 ||
      destinatariNomiSet.size > 0 ||
      hasTagTutti;

    onAggiornaPost(
      {
        ...post,
        commenti: commentiAggiornati
      },
      hasNotifica
        ? {
            destinatariNomi: Array.from(destinatariNomiSet),
            destinatariIds: Array.from(destinatariIdsSet),
            testoCommento: testoDaInviare,
            autoreCommentoId: currentUserId,
            sottoTipo,
            menzioniIds: menzioniIdsPuliti,
            menzioniNomi: menzioniNomiPuliti,
            taggaTutti: hasTagTutti,
            rispostaAAutoreId: parentAutoreId && parentAutoreId !== idMittente ? parentAutoreId : undefined,
            rispostaAAutoreNome:
              parentAutoreNome && parentAutoreNome.trim().toLowerCase() !== nomeMittente
                ? parentAutoreNome.trim()
                : undefined,
            sezioneTargetId: post.sezioneTargetId || 'tutte',
          }
        : undefined,
      {
        actionType: 'comment',
        commentId: nuovoItem.id,
        parentCommentId: parentCommentoId || undefined,
        parentAutoreNome: parentAutoreNome || undefined,
        parentAutoreId: parentAutoreId || undefined,
        autoreNome: nomeAutoreEffettivo,
        autoreRuolo: ruoloEffettivo,
        testo: testoDaInviare,
        dataOra: dataOraStr,
      }
    );

    chiudiMenuMenzioni();
    if (parentCommentoId) {
      setTestoRisposta('');
      setRispostaAId(null);
      setRispostaANome(null);
      setRispostaAAutoreId(null);
    } else {
      setNuovoCommento('');
    }

    const msgFeedback = menzioniEstratte.taggaTutti
      ? '✓ Commento pubblicato con @tutti (notifica a tutti gli account del post)!'
      : menzioniEstratte.menzionatiNomi.length > 0
      ? `✓ Commento pubblicato (${menzioniEstratte.menzionatiNomi.map((n) => `@${n}`).join(', ')})!`
      : '✓ Commento pubblicato con successo!';
    setFeedbackInviato(msgFeedback);
    setTimeout(() => setFeedbackInviato(null), 4000);

    soundEngine.playStandardNotificationChime();
  };

  // 4. ELIMINA COMMENTO (RISERVATO A ADMIN E PRESIDENTE)
  const handleConfermaEliminaCommento = () => {
    if (!isAdmin && !isPresidente) {
      setFeedbackInviato('⛔ Solo Amministratore e Presidente possono eliminare i commenti.');
      setTimeout(() => setFeedbackInviato(null), 3500);
      setCommentoDaEliminareId(null);
      return;
    }

    if (!commentoDaEliminareId) return;

    const commentiFiltrati = commenti.filter(
      (c) => c.id !== commentoDaEliminareId && c.rispostaACommentoId !== commentoDaEliminareId
    );

    onAggiornaPost({
      ...post,
      commenti: commentiFiltrati
    });

    setCommentoDaEliminareId(null);
  };

  // Separa commenti principali (senza genitore) e risposte
  const commentiPrincipali = commenti.filter((c) => !c.rispostaACommentoId);
  const risposteMap: Record<string, CommentoBacheca[]> = {};
  commenti.forEach((c) => {
    if (c.rispostaACommentoId) {
      if (!risposteMap[c.rispostaACommentoId]) {
        risposteMap[c.rispostaACommentoId] = [];
      }
      risposteMap[c.rispostaACommentoId].push(c);
    }
  });

  const placeholderTagHint =
    regole.tagAccount && regole.tagTutti
      ? 'Scrivi @ per taggare uno o più account oppure @tutti'
      : regole.tagAccount
      ? 'Scrivi @ per taggare uno o più account'
      : regole.tagTutti
      ? 'Scrivi @tutti per avvisare tutti gli account del post'
      : '';

  return (
    <div className="mt-3 pt-3 border-t border-slate-800/80">
      {/* BARRA AZIONI POST: MI PIACE & CONTEGGIO COMMENTI */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleLikePost}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              postPiaciuto
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/50 shadow-sm shadow-rose-950'
                : 'bg-slate-800/70 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60'
            }`}
            title={postPiaciuto ? 'Rimuovi Mi Piace' : 'Metti Mi Piace a questo post'}
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                postPiaciuto ? 'fill-rose-500 text-rose-500 animate-bounce' : 'text-slate-400'
              }`}
            />
            <span>{postPiaciuto ? 'Ti piace' : 'Mi piace'}</span>
            {likesPost.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-slate-900 text-[10px] text-rose-300 font-black">
                {likesPost.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAperto(!aperto)}
            className="px-3 py-1.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
            <span>
              {commenti.length === 0
                ? 'Commenta'
                : `${commenti.length} ${commenti.length === 1 ? 'Commento' : 'Commenti'}`}
            </span>
            {aperto ? (
              <ChevronUp className="w-3 h-3 text-slate-400" />
            ) : (
              <ChevronDown className="w-3 h-3 text-slate-400" />
            )}
          </button>
        </div>

        {(isAdmin || isPresidente) && (
          <div className="flex items-center gap-1 text-[10px] text-amber-400/90 font-medium bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-800/40">
            <Shield className="w-3 h-3 text-amber-400" />
            <span>Modera Commenti ({isAdmin ? 'Admin' : 'Presidente'})</span>
          </div>
        )}
      </div>

      {/* SEZIONE APERTA DEI COMMENTI E DELLE RISPOSTE */}
      {aperto && (
        <div className="mt-3.5 space-y-3 animate-in fade-in">
          {commenti.length === 0 ? (
            <div className="text-center py-4 bg-slate-950/50 rounded-2xl border border-dashed border-slate-800 text-slate-400 text-xs">
              <MessageSquare className="w-6 h-6 mx-auto mb-1.5 text-slate-600" />
              <p className="font-medium text-slate-300">Nessun commento finora.</p>
              <p className="text-[11px] text-slate-500">
                Sii il primo a commentare questa comunicazione della bacheca.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {commentiPrincipali.map((comm) => {
                const commLikes = comm.likes || [];
                const giaPiaciutoComm = commLikes.some(
                  (u) => u === currentUserId || u.toLowerCase() === currentUserName.toLowerCase()
                );
                const risposteAQuesto = risposteMap[comm.id] || [];

                return (
                  <div
                    key={comm.id}
                    className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800/90 space-y-2 relative group hover:border-violet-500/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-violet-600 to-indigo-700 text-white font-black text-[10px] flex items-center justify-center shadow">
                          {comm.autoreNome ? comm.autoreNome.charAt(0).toUpperCase() : 'V'}
                        </div>
                        <span className="font-bold text-white text-xs">{comm.autoreNome}</span>
                        {comm.autoreRuolo && (
                          <span
                            className={`text-[9.5px] px-2 py-0.2 rounded-full font-black uppercase border ${
                              comm.autoreRuolo.toLowerCase().includes('admin')
                                ? 'bg-red-950 text-red-300 border-red-800/60'
                                : comm.autoreRuolo.toLowerCase().includes('presidente')
                                ? 'bg-amber-950 text-amber-300 border-amber-700/60'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {comm.autoreRuolo}
                          </span>
                        )}
                        {comm.taggaTutti && (
                          <span className="text-[9.5px] px-2 py-0.2 rounded-full bg-amber-500/15 border border-amber-400/50 text-amber-300 font-bold inline-flex items-center gap-1">
                            <Users className="w-2.5 h-2.5" />
                            Visibile a tutti
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                          <Clock className="w-2.5 h-2.5" />
                          <span>{comm.dataOra}</span>
                        </span>
                      </div>

                      {(isAdmin || isPresidente) && (
                        <button
                          type="button"
                          onClick={() => setCommentoDaEliminareId(comm.id)}
                          className="p-1 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                          title="Elimina commento (Riservato Admin & Presidente)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line pl-8 font-normal">
                      {renderTestoConMenzioni(comm.testo)}
                    </p>

                    <div className="pl-8 flex items-center gap-3 text-[11px] pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleLikeCommento(comm.id)}
                        className={`font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                          giaPiaciutoComm ? 'text-rose-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Heart
                          className={`w-3 h-3 ${
                            giaPiaciutoComm ? 'fill-rose-500 text-rose-500' : ''
                          }`}
                        />
                        <span>{giaPiaciutoComm ? 'Ti piace' : 'Mi piace'}</span>
                        {commLikes.length > 0 && (
                          <span className="text-[10px] font-black text-rose-300">
                            ({commLikes.length})
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          chiudiMenuMenzioni();
                          if (rispostaAId === comm.id && rispostaANome === comm.autoreNome) {
                            setRispostaAId(null);
                            setRispostaANome(null);
                            setRispostaAAutoreId(null);
                            setTestoRisposta('');
                          } else {
                            setRispostaAId(comm.id);
                            setRispostaANome(comm.autoreNome);
                            setRispostaAAutoreId(comm.autoreId || null);
                            setTestoRisposta(`@${comm.autoreNome} `);
                          }
                        }}
                        className="text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <CornerDownRight className="w-3 h-3" />
                        <span>Rispondi</span>
                      </button>
                    </div>

                    {rispostaAId === comm.id && (
                      <div className="ml-8 mt-2.5 p-2.5 rounded-xl bg-slate-950 border border-violet-500/50 space-y-2 animate-in fade-in">
                        <div className="flex items-center justify-between text-[11px] text-violet-300">
                          <span className="flex items-center gap-1 font-bold">
                            <CornerDownRight className="w-3 h-3" />
                            Risposta a @{rispostaANome}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              chiudiMenuMenzioni();
                              setRispostaAId(null);
                              setRispostaANome(null);
                              setRispostaAAutoreId(null);
                              setTestoRisposta('');
                            }}
                            className="text-slate-400 hover:text-white text-[10px] cursor-pointer"
                          >
                            Annulla
                          </button>
                        </div>
                        <div className="flex items-end gap-2">
                          <textarea
                            ref={replyTextareaRef}
                            rows={2}
                            value={testoRisposta}
                            onChange={(e) => {
                              const val = e.target.value;
                              setTestoRisposta(val);
                              aggiornaMenuMenzioni('reply', val, e.target.selectionStart ?? val.length);
                            }}
                            onClick={(e) => {
                              const el = e.currentTarget;
                              aggiornaMenuMenzioni('reply', el.value, el.selectionStart ?? el.value.length);
                            }}
                            placeholder={`Scrivi una risposta a ${rispostaANome}...${placeholderTagHint ? ` (${placeholderTagHint})` : ''}`}
                            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 resize-none"
                            onKeyDown={(e) =>
                              handleMentionKeyDown(e, 'reply', () =>
                                handleInviaCommento(
                                  comm.id,
                                  rispostaANome || comm.autoreNome,
                                  rispostaAAutoreId || comm.autoreId
                                )
                              )
                            }
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleInviaCommento(
                                comm.id,
                                rispostaANome || comm.autoreNome,
                                rispostaAAutoreId || comm.autoreId
                              )
                            }
                            disabled={!testoRisposta.trim()}
                            className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-all shrink-0"
                          >
                            <Send className="w-3 h-3" />
                            <span>Invia</span>
                          </button>
                        </div>
                        {renderMenuMenzioni('reply')}
                        {renderChipsAnteprimaTag(anteprimaTagReply)}
                      </div>
                    )}

                    {risposteAQuesto.length > 0 && (
                      <div className="ml-8 mt-2 space-y-2 border-l-2 border-violet-500/30 pl-3">
                        {risposteAQuesto.map((risp) => {
                          const rispLikes = risp.likes || [];
                          const giaPiaciutoRisp = rispLikes.some(
                            (u) => u === currentUserId || u.toLowerCase() === currentUserName.toLowerCase()
                          );

                          return (
                            <div
                              key={risp.id}
                              className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5 hover:border-violet-500/30 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <div className="w-5 h-5 rounded bg-indigo-700 text-white font-black text-[9px] flex items-center justify-center">
                                    {risp.autoreNome ? risp.autoreNome.charAt(0).toUpperCase() : 'V'}
                                  </div>
                                  <span className="font-bold text-white text-xs">{risp.autoreNome}</span>
                                  {risp.rispostaANominativo && (
                                    <span className="text-[10px] text-violet-400 font-medium">
                                      → @{risp.rispostaANominativo}
                                    </span>
                                  )}
                                  {risp.autoreRuolo && (
                                    <span
                                      className={`text-[9px] px-1.5 py-0.2 rounded-full font-black uppercase border ${
                                        risp.autoreRuolo.toLowerCase().includes('admin')
                                          ? 'bg-red-950 text-red-300 border-red-800/60'
                                          : risp.autoreRuolo.toLowerCase().includes('presidente')
                                          ? 'bg-amber-950 text-amber-300 border-amber-700/60'
                                          : 'bg-slate-800 text-slate-300 border-slate-700'
                                      }`}
                                    >
                                      {risp.autoreRuolo}
                                    </span>
                                  )}
                                  {risp.taggaTutti && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500/15 border border-amber-400/50 text-amber-300 font-bold inline-flex items-center gap-0.5">
                                      <Users className="w-2.5 h-2.5" />
                                      @tutti
                                    </span>
                                  )}
                                  <span className="text-[9.5px] text-slate-500 font-mono">
                                    {risp.dataOra}
                                  </span>
                                </div>

                                {(isAdmin || isPresidente) && (
                                  <button
                                    type="button"
                                    onClick={() => setCommentoDaEliminareId(risp.id)}
                                    className="p-1 rounded text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                                    title="Elimina risposta (Riservato Admin & Presidente)"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line font-normal">
                                {renderTestoConMenzioni(risp.testo)}
                              </p>

                              <div className="flex items-center gap-3 text-[10.5px] pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleLikeCommento(risp.id)}
                                  className={`font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                    giaPiaciutoRisp ? 'text-rose-400 font-bold' : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <Heart
                                    className={`w-3 h-3 ${
                                      giaPiaciutoRisp ? 'fill-rose-500 text-rose-500' : ''
                                    }`}
                                  />
                                  <span>{giaPiaciutoRisp ? 'Ti piace' : 'Mi piace'}</span>
                                  {rispLikes.length > 0 && (
                                    <span className="text-[9.5px] font-black text-rose-300">
                                      ({rispLikes.length})
                                    </span>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    chiudiMenuMenzioni();
                                    setRispostaAId(comm.id);
                                    setRispostaANome(risp.autoreNome);
                                    setRispostaAAutoreId(risp.autoreId || null);
                                    setTestoRisposta(`@${risp.autoreNome} `);
                                  }}
                                  className="text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <CornerDownRight className="w-3 h-3" />
                                  <span>Rispondi</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* FORM INSERIMENTO NUOVO COMMENTO PRINCIPALE */}
          <div className="pt-2">
            {feedbackInviato && (
              <div className="mb-2 px-3 py-1.5 rounded-xl bg-emerald-950/80 border border-emerald-500/80 text-emerald-300 text-xs font-bold flex items-center gap-1.5 animate-in fade-in">
                <span>{feedbackInviato}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px] text-slate-300 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded bg-violet-600 text-white font-black text-[9px] flex items-center justify-center">
                  {(nomePersonalizzato || currentUserName || 'V').charAt(0).toUpperCase()}
                </div>
                <span>
                  Commenta come <strong>{nomePersonalizzato || currentUserName || 'Volontario'}</strong>
                  {isAdmin ? ' (Admin)' : isPresidente ? ' (Presidente)' : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMostraModificaNome(!mostraModificaNome)}
                className="text-[10px] text-violet-400 hover:text-violet-300 underline cursor-pointer"
              >
                {mostraModificaNome ? 'Chiudi' : 'Modifica firma nome'}
              </button>
            </div>

            {mostraModificaNome && (
              <div className="mb-2 p-2 rounded-xl bg-slate-900 border border-violet-500/40 flex items-center gap-2">
                <label className="text-[10px] text-slate-400 shrink-0">Il tuo Nome:</label>
                <input
                  type="text"
                  value={nomePersonalizzato}
                  onChange={(e) => setNomePersonalizzato(e.target.value)}
                  placeholder="Nome e Cognome..."
                  className="flex-1 bg-slate-950 px-2.5 py-1 rounded-lg text-xs text-white border border-slate-700 focus:outline-none focus:border-violet-500"
                />
              </div>
            )}

            <div className="flex items-end gap-2 bg-slate-950 p-2 rounded-2xl border border-slate-800 focus-within:border-violet-500 transition-colors">
              <textarea
                ref={mainTextareaRef}
                rows={2}
                value={nuovoCommento}
                onChange={(e) => {
                  const val = e.target.value;
                  setNuovoCommento(val);
                  aggiornaMenuMenzioni('main', val, e.target.selectionStart ?? val.length);
                }}
                onClick={(e) => {
                  const el = e.currentTarget;
                  aggiornaMenuMenzioni('main', el.value, el.selectionStart ?? el.value.length);
                }}
                placeholder={
                  placeholderTagHint
                    ? `Scrivi un commento... (${placeholderTagHint})`
                    : 'Scrivi un commento su questo avviso... (Premi Invio per inviare)'
                }
                className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none resize-none px-1"
                onKeyDown={(e) => handleMentionKeyDown(e, 'main', () => handleInviaCommento())}
              />
              <button
                type="button"
                onClick={() => handleInviaCommento()}
                disabled={!nuovoCommento.trim()}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer transition-all shadow-md active:scale-95 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Commenta</span>
              </button>
            </div>

            {renderMenuMenzioni('main')}
            {renderChipsAnteprimaTag(anteprimaTagMain)}
            {placeholderTagHint && (
              <p className="mt-1 px-1 text-[10px] text-slate-500 flex items-center gap-1">
                <AtSign className="w-2.5 h-2.5 text-violet-400" />
                <span>{placeholderTagHint}. Ripeti @ per aggiungere altri tag.</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* MODALE CONFERMA ELIMINAZIONE COMMENTO (ADMIN / PRESIDENTE) */}
      {commentoDaEliminareId && (
        <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-red-500/80 rounded-2xl max-w-sm w-full p-4 space-y-3 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center gap-2.5 text-red-400">
              <AlertTriangle className="w-5 h-5" />
              <h4 className="font-bold text-sm text-white">Conferma Eliminazione</h4>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Sei sicuro di voler eliminare questo commento e le eventuali risposte collegate?
              L'operazione è riservata ad Amministratore e Presidente.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCommentoDaEliminareId(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleConfermaEliminaCommento}
                className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase cursor-pointer transition-colors"
              >
                Elimina Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
