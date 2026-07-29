import { Icon } from '../components/Icon'

export default function WelcomeScreen({ election, voterStatus, onStart, onAdminRequest, onSecretTap, onResetVoterToken }) {
  const completed = voterStatus.completed || []
  const totalSessions = election?.sessions?.length || 0
  const allDone = totalSessions > 0 && completed.length >= totalSessions
  // Nome da eleição totalmente editável (vem do banco, configurado na aba Geral)
  const electionName = election?.name || 'Eleição'

  return (
    <div className="min-h-screen gradient-bg p-4">
      <div className="max-w-2xl mx-auto pt-8">
        <div className="glass card-shadow rounded-2xl p-6 md:p-8 fade-in">
          <div className="text-center mb-6">
            <div className="bg-indigo-600 text-white w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <Icon name="vote" className="w-8 h-8" />
            </div>
            {/* Nome da eleição em destaque, editável via aba Geral do admin */}
            <h1
              onClick={onSecretTap}
              className="text-2xl md:text-3xl font-bold text-slate-800 cursor-default select-none"
              title="5 cliques para acesso administrativo"
            >
              {electionName}
            </h1>
            {election?.location_name && (
              <p className="text-xs text-slate-400 mt-1">📍 {election.location_name}</p>
            )}
          </div>

          {totalSessions === 0 ? (
            <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg text-amber-800 text-sm">
              Nenhuma sessão de votação cadastrada ainda. O administrador precisa configurar as sessões antes de iniciar.
            </div>
          ) : (
            <>
              <div className="bg-slate-50 rounded-lg p-4 mb-4">
                <h2 className="font-semibold text-slate-700 mb-2">Sessões de Votação</h2>
                {/* Texto da versão offline: "Você passará por todas as sessões em sequência..." */}
                <p className="text-xs text-slate-500 mb-3 italic">
                  Você passará por todas as sessões em sequência. O voto em cada uma é único.
                </p>
                <ul className="space-y-2">
                  {election.sessions.map((s, i) => {
                    const done = completed.some(c => c.session_id === s.id)
                    return (
                      <li key={s.id} className="flex items-center gap-3">
                        {/* Número da sessão dentro do círculo */}
                        {done ? (
                          <div className="w-8 h-8 rounded-full bg-emerald-500 text-white font-bold text-sm flex items-center justify-center flex-shrink-0">
                            <Icon name="check" className="w-4 h-4" />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center flex-shrink-0 border-2 border-indigo-200">
                            {i + 1}
                          </div>
                        )}
                        <span className={done ? 'text-slate-700' : 'text-slate-600'}>
                          {s.title}
                        </span>
                        <span className="text-xs text-slate-400 ml-auto">
                          {s.votes_required} voto(s) • {s.candidates?.length || 0} candidatos
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>

              {allDone ? (
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-lg text-emerald-800 text-sm text-center">
                  ✅ Você já concluiu todas as sessões desta eleição.
                </div>
              ) : (
                <button
                  onClick={onStart}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-lg font-semibold"
                >
                  {completed.length > 0 ? 'Continuar Votação' : 'Iniciar Votação'}
                </button>
              )}

              {completed.length > 0 && !allDone && (
                <p className="text-xs text-center text-slate-500 mt-2">
                  Você já concluiu {completed.length} de {totalSessions} sessões.
                </p>
              )}
            </>
          )}

          <div className="text-center mt-6">
            <button onClick={onAdminRequest} className="text-slate-400 hover:text-slate-700 text-xs underline">
              Acesso administrativo
            </button>
          </div>

          {import.meta.env.DEV && (
            <div className="text-center mt-2">
              <button onClick={onResetVoterToken} className="text-slate-300 hover:text-red-500 text-xs underline">
                (dev) Limpar token de eleitor
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
