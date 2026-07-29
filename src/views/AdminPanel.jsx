import { useState, useEffect, useRef } from 'react'
import { Icon } from '../components/Icon'
import { supabase, ELECTION_ID } from '../lib/supabase'
import ResultsView from './ResultsView'

// adminPassword movido para depois de setAdminPassword

function setAdminPassword(p) {
  try { sessionStorage.setItem('admin_pwd', p) } catch {}
  try { localStorage.setItem('admin_pwd', p) } catch {}
}

function adminPassword() {
  try { return localStorage.getItem('admin_pwd') || sessionStorage.getItem('admin_pwd') || '' } catch { return '' }
}

export default function AdminPanel({ election, setElection, onLogout, onDataChanged }) {
  const [tab, setTab] = useState('general')
  const [message, setMessage] = useState('')
  const [results, setResults] = useState([])
  const [resultsSessionId, setResultsSessionId] = useState(null)
  const [receipts, setReceipts] = useState([])
  const [sessions, setSessions] = useState([])
  const [editingSession, setEditingSession] = useState(null)
  const [showSessionModal, setShowSessionModal] = useState(false)
  const [newPwd, setNewPwd] = useState('')
  const [oldPwd, setOldPwd] = useState('')
  const [electionForm, setElectionForm] = useState(null)
  const [backupMessage, setBackupMessage] = useState('')
  const [voterToken, setVoterToken] = useState(() => { try { return localStorage.getItem('voter_token') || '' } catch { return '' } })

  useEffect(() => {
    if (election) {
      setSessions(election.sessions || [])
      setElectionForm({
        name: election.name,
        location_name: election.location_name,
        location_lat: election.location_lat,
        location_lng: election.location_lng,
        location_radius: election.location_radius,
        geo_required: election.geo_required
      })
    }
  }, [election])

  function showMessage(msg) {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3500)
  }

  async function callAdmin(fn, args) {
    const pwd = adminPassword()
    const { data, error } = await supabase.rpc(fn, { p_election_id: ELECTION_ID, p_password: pwd, ...args })
    if (error) throw error
    if (data && data.error === 'unauthorized') throw new Error('Senha expirou - faça login novamente')
    return data
  }

  async function saveGeneral() {
    try {
      await callAdmin('admin_update_election', {
        p_name: electionForm.name,
        p_location_name: electionForm.location_name,
        p_location_lat: electionForm.location_lat ? parseFloat(electionForm.location_lat) : null,
        p_location_lng: electionForm.location_lng ? parseFloat(electionForm.location_lng) : null,
        p_location_radius: parseInt(electionForm.location_radius) || 100,
        p_geo_required: electionForm.geo_required
      })
      showMessage('Configurações salvas')
      onDataChanged()
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function useCurrentLocation() {
    if (!navigator.geolocation) return showMessage('Geolocalização não suportada')
    navigator.geolocation.getCurrentPosition(
      pos => {
        setElectionForm({ ...electionForm, location_lat: pos.coords.latitude, location_lng: pos.coords.longitude })
        showMessage('Coordenadas capturadas')
      },
      err => showMessage('Erro ao obter localização: ' + err.message)
    )
  }

  async function changePassword() {
    if (newPwd.length < 4) return showMessage('Mínimo de 4 caracteres')
    try {
      const { data, error } = await supabase.rpc('admin_change_password', {
        p_election_id: ELECTION_ID,
        p_old_password: oldPwd,
        p_new_password: newPwd
      })
      if (error) throw error
      if (!data) throw new Error('Senha atual incorreta')
      // Persistir senha em localStorage (e sessionStorage) para que o
      // próximo login — mesmo após reload — reconheça a nova senha.
      try { localStorage.setItem('admin_pwd', newPwd) } catch {}
      try { sessionStorage.setItem('admin_pwd', newPwd) } catch {}
      setNewPwd('')
      setOldPwd('')
      showMessage('Senha alterada')
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function openSessionsTab() {
    setTab('sessions')
    try {
      const data = await callAdmin('admin_get_results', {})
      setResults(data || [])
      if (data && data.length > 0) setResultsSessionId(data[0].session_id)
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function openResultsTab() {
    setTab('results')
    try {
      const data = await callAdmin('admin_get_results', {})
      setResults(data || [])
      if (data && data.length > 0) setResultsSessionId(data[0].session_id)
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function openAuditTab() {
    setTab('audit')
    try {
      const data = await callAdmin('admin_list_receipts', {})
      setReceipts(data || [])
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function saveSession(form) {
    try {
      const candidates = form.candidates.split('\n').map(s => s.trim()).filter(s => s)
      if (form.id) {
        await callAdmin('admin_update_session', {
          p_session_id: form.id,
          p_title: form.title,
          p_votes_required: parseInt(form.votes_required),
          p_candidates: candidates,
          p_is_active: form.is_active
        })
      } else {
        await callAdmin('admin_create_session', {
          p_title: form.title,
          p_votes_required: parseInt(form.votes_required),
          p_candidates: candidates
        })
      }
      setShowSessionModal(false)
      setEditingSession(null)
      showMessage('Sessão salva')
      onDataChanged()
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function deleteSession(s) {
    if (!confirm(`Excluir a sessão "${s.title}"? Todos os votos desta sessão serão perdidos.`)) return
    try {
      await callAdmin('admin_delete_session', { p_session_id: s.id })
      showMessage('Sessão excluída')
      onDataChanged()
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function resetSession(s) {
    if (!confirm(`Reiniciar "${s.title}"? Os votos e o comprovante desta sessão serão zerados.`)) return
    try {
      await callAdmin('admin_reset_session', { p_session_id: s.id })
      showMessage('Sessão reiniciada')
      openResultsTab()
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  async function resetAll() {
    if (!confirm('Zerar TUDO? Todos os votos e comprovantes de TODAS as sessões serão removidos. Esta ação é irreversível.')) return
    try {
      await callAdmin('admin_reset_all', {})
      showMessage('Tudo zerado')
      openResultsTab()
    } catch (e) { showMessage('Erro: ' + e.message) }
  }

  function exportBackup() {
    try {
      const data = {
        version: 1,
        exported_at: new Date().toISOString(),
        election: election,
        election_form: electionForm
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `backup-${(election?.name || 'eleicao').replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${new Date().toISOString().slice(0,10)}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setBackupMessage('Backup exportado com sucesso.')
      setTimeout(() => setBackupMessage(''), 3500)
    } catch (e) {
      setBackupMessage('Erro ao exportar: ' + e.message)
    }
  }

  function importBackup(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!confirm('Restaurar este backup? Os dados atuais da eleição serão substituídos. Continuar?')) {
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result)
        if (!data.election_form && !data.election) throw new Error('Arquivo inválido')
        const f = data.election_form || data.election
        await callAdmin('admin_update_election', {
          p_name: f.name,
          p_location_name: f.location_name,
          p_location_lat: f.location_lat ? parseFloat(f.location_lat) : null,
          p_location_lng: f.location_lng ? parseFloat(f.location_lng) : null,
          p_location_radius: parseInt(f.location_radius) || 100,
          p_geo_required: !!f.geo_required
        })
        setBackupMessage('Backup restaurado. Recarregando...')
        setTimeout(() => onDataChanged(), 1500)
      } catch (err) {
        setBackupMessage('Erro ao restaurar: ' + err.message)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  function logout() {
    sessionStorage.removeItem('admin_auth')
    sessionStorage.removeItem('admin_pwd')
    try { localStorage.removeItem('admin_pwd') } catch {}
    onLogout()
  }

  const tabs = [
    { id: 'general', label: 'Geral', icon: 'settings' },
    { id: 'sessions', label: 'Sessões', icon: 'vote' },
    { id: 'results', label: 'Resultados', icon: 'chart' },
    { id: 'audit', label: 'Auditoria', icon: 'lock' },
    { id: 'security', label: 'Segurança', icon: 'shield' }
  ]

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="gradient-bg text-white p-4 shadow-lg">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-white/20 p-2 rounded-lg">
              <Icon name="settings" className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Painel Administrativo</h1>
              <p className="text-sm text-indigo-200">{election?.name}</p>
            </div>
          </div>
          <button onClick={logout} className="flex items-center gap-2 bg-white/20 hover:bg-white/30 px-4 py-2 rounded-lg text-sm font-medium">
            <Icon name="logout" className="w-4 h-4" /> Sair
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto p-4">
        {message && <div className="bg-emerald-100 border border-emerald-300 text-emerald-800 px-4 py-2 rounded-lg mb-4 fade-in">{message}</div>}

        <div className="flex gap-2 mb-6 overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => {
                if (t.id === 'sessions') openSessionsTab()
                else if (t.id === 'results') openResultsTab()
                else if (t.id === 'audit') openAuditTab()
                else setTab(t.id)
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium whitespace-nowrap ${tab === t.id ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
            >
              <Icon name={t.icon} className="w-4 h-4" /> {t.label}
            </button>
          ))}
        </div>

        {tab === 'general' && electionForm && (
          <div className="bg-white card-shadow rounded-2xl p-6 fade-in space-y-4">
            <h2 className="text-lg font-bold text-slate-800">Configurações Gerais</h2>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nome da Eleição</label>
              <input type="text" value={electionForm.name} onChange={e => setElectionForm({ ...electionForm, name: e.target.value })}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
            </div>

            <div className="border-t pt-4">
              <h3 className="font-semibold text-slate-700 mb-3">Local de Votação</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nome do local</label>
                  <input type="text" value={electionForm.location_name} onChange={e => setElectionForm({ ...electionForm, location_name: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Latitude</label>
                    <input type="number" step="any" value={electionForm.location_lat || ''} onChange={e => setElectionForm({ ...electionForm, location_lat: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Longitude</label>
                    <input type="number" step="any" value={electionForm.location_lng || ''} onChange={e => setElectionForm({ ...electionForm, location_lng: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <button onClick={useCurrentLocation} className="text-sm bg-slate-200 hover:bg-slate-300 px-3 py-1 rounded">
                  Usar minha localização atual
                </button>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Raio permitido (metros): <b>{electionForm.location_radius}m</b></label>
                  <input type="range" min="10" max="500" value={electionForm.location_radius} onChange={e => setElectionForm({ ...electionForm, location_radius: parseInt(e.target.value) })}
                    className="w-full" />
                </div>
              </div>
            </div>

            <div className="border-t pt-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={electionForm.geo_required} onChange={e => setElectionForm({ ...electionForm, geo_required: e.target.checked })}
                  className="w-5 h-5" />
                <div>
                  <span className="font-semibold text-slate-800">Exigir geolocalização</span>
                  <p className="text-xs text-slate-500">Quando ativado, o eleitor só pode votar se estiver dentro do raio configurado.</p>
                </div>
              </label>
            </div>

            <button onClick={saveGeneral} className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg font-semibold">
              Salvar Configurações
            </button>


            <div className="border-t pt-4">
              <h3 className="font-semibold text-slate-700 mb-2">Backup e Restauração</h3>
              <p className="text-xs text-slate-500 mb-2">Exporte todos os dados da eleição (configuração, sessões, candidatos) para um arquivo JSON, ou restaure um backup anterior.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={exportBackup}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm"
                >
                  Exportar tudo (JSON)
                </button>
                <label className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm cursor-pointer">
                  Restaurar de arquivo JSON
                  <input type="file" accept="application/json" onChange={importBackup} className="hidden" />
                </label>
              </div>
              {backupMessage && <p className="text-xs mt-2 text-slate-600">{backupMessage}</p>}
            </div>

            <div className="border-t pt-4">
              <h3 className="font-semibold text-slate-700 mb-2">Alterar Senha</h3>
              <div className="space-y-2">
                <input type="password" placeholder="Senha atual" value={oldPwd} onChange={e => setOldPwd(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <div className="flex gap-2">
                  <input type="password" placeholder="Nova senha (mín. 4 caracteres)" value={newPwd} onChange={e => setNewPwd(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                  <button onClick={changePassword} className="bg-slate-700 hover:bg-slate-800 text-white px-4 py-2 rounded-lg text-sm">
                    Alterar
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t pt-4">
              <h3 className="font-bold text-red-600 mb-2">Zona de perigo</h3>
              <button onClick={resetAll} className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 text-sm">
                Zerar TUDO (votos e comprovantes)
              </button>
            </div>
          </div>
        )}

        {tab === 'sessions' && (
          <div className="bg-white card-shadow rounded-2xl p-6 fade-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-800">Sessões de Votação</h2>
              <button onClick={() => { setEditingSession({ title: '', votes_required: 1, candidates: '', is_active: true }); setShowSessionModal(true) }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg flex items-center gap-2">
                <Icon name="plus" className="w-4 h-4" /> Nova Sessão
              </button>
            </div>

            <div className="space-y-2">
              {sessions.length === 0 && <p className="text-center text-slate-400 py-8">Nenhuma sessão cadastrada</p>}
              {sessions.map((s, i) => (
                <div key={s.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                  <div className="bg-indigo-100 text-indigo-700 font-bold w-8 h-8 rounded-full flex items-center justify-center">{i + 1}</div>
                  <div className="flex-1">
                    <p className="font-semibold">{s.title}</p>
                    <p className="text-xs text-slate-500">{s.votes_required} voto(s) • {s.candidates?.length || 0} candidatos</p>
                  </div>
                  <button onClick={() => resetSession(s)} className="text-amber-600 hover:bg-amber-50 p-2 rounded" title="Reiniciar sessão">
                    <Icon name="refresh" className="w-4 h-4" />
                  </button>
                  <button onClick={() => { setEditingSession({ ...s, candidates: (s.candidates || []).map(c => c.name).join('\n') }); setShowSessionModal(true) }}
                    className="text-blue-600 hover:bg-blue-50 p-2 rounded">
                    <Icon name="edit" className="w-4 h-4" />
                  </button>
                  <button onClick={() => deleteSession(s)} className="text-red-600 hover:bg-red-50 p-2 rounded">
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {showSessionModal && (
              <SessionModal
                session={editingSession}
                onSave={saveSession}
                onClose={() => { setShowSessionModal(false); setEditingSession(null) }}
              />
            )}
          </div>
        )}

        {tab === 'results' && (
          <ResultsView
            results={results}
            sessionId={resultsSessionId}
            onSelectSession={setResultsSessionId}
            electionName={election?.name}
          />
        )}

        {tab === 'security' && (
          <div className="bg-white card-shadow rounded-2xl p-6 fade-in space-y-4">
            <h2 className="text-lg font-bold text-slate-800">Segurança e Bloqueio por Dispositivo</h2>

            <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg text-sm text-amber-800">
              <p className="font-semibold mb-1">Como funciona o bloqueio por dispositivo</p>
              <p>Cada navegador/dispositivo recebe um <b>token opaco</b> gerado aleatoriamente e armazenado no <code>localStorage</code>. Esse token é único por navegador e impede que o mesmo dispositivo vote duas vezes na mesma sessão de votação. O token <b>não é fingerprint</b> do dispositivo — apenas um identificador aleatório da sessão do navegador.</p>
            </div>

            <div className="bg-slate-50 p-4 rounded-lg">
              <p className="text-sm text-slate-600 mb-1">Token de eleitor ativo neste navegador:</p>
              <p className="font-mono text-xs text-slate-700 break-all">{voterToken || '(nenhum — abra a urna para gerar)'}</p>
              <button
                onClick={() => { if (confirm('Reiniciar a sessão de votação neste dispositivo? O token será descartado e o eleitor poderá votar novamente.')) { localStorage.removeItem('voter_token'); setVoterToken(''); showMessage('Sessão de votação reiniciada. O eleitor poderá votar novamente.') } }}
                className="mt-3 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm"
              >
                Reiniciar Sessão de Votação (dispositivos)
              </button>
            </div>

            <div className="border-t pt-4">
              <h3 className="font-bold text-red-600 mb-2">Zona de perigo</h3>
              <div className="space-y-2">
                <button onClick={resetAll} className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 text-sm block w-full text-left">
                  Zerar TUDO (votos e comprovantes de todas as sessões)
                </button>
                <p className="text-xs text-slate-500">Use para reiniciar completamente a eleição. Os tokens dos dispositivos continuam válidos; eles podem votar novamente porque os registros de conclusão foram apagados.</p>
              </div>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="bg-white card-shadow rounded-2xl p-6 fade-in">
            <h2 className="text-lg font-bold text-slate-800 mb-4">Comprovantes de Votação</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="p-3 font-semibold">Código</th>
                    <th className="p-3 font-semibold">Data/Hora</th>
                    <th className="p-3 font-semibold">Sessões Votadas</th>
                    <th className="p-3 font-semibold">Candidatos Votados</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.length === 0 && (
                    <tr><td colSpan="4" className="p-8 text-center text-slate-400">Nenhum comprovante emitido</td></tr>
                  )}
                  {receipts.map(r => {
                    const completions = r.session_completions || []
                    return (
                      <tr key={r.receipt_code} className="border-b hover:bg-slate-50">
                        <td className="p-3 font-mono text-indigo-700">{r.receipt_code}</td>
                        <td className="p-3 text-xs">{new Date(r.created_at).toLocaleString('pt-BR')}</td>
                        <td className="p-3 text-slate-700">{completions.map(c => c.session_title).join(', ')}</td>
                        <td className="p-3 text-xs text-slate-600">
                          {completions.map(c => `${c.session_title}: ${(c.voted_candidates || []).join(', ')}${c.blank_count > 0 ? ' + ' + c.blank_count + ' branco(s)' : ''}`).join('; ')}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function SessionModal({ session, onSave, onClose }) {
  const [form, setForm] = useState(session)

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-bold mb-4">{form.id ? 'Editar' : 'Nova'} Sessão</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Título</label>
            <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="Ex: Presbíteros" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Votos obrigatórios: <b>{form.votes_required}</b></label>
            <div className="flex gap-2">
              <input type="number" min="1" max="10" value={form.votes_required} onChange={e => setForm({ ...form, votes_required: parseInt(e.target.value) || 1 })}
                className="w-20 px-3 py-2 border border-slate-300 rounded-lg" />
              <input type="range" min="1" max="10" value={form.votes_required} onChange={e => setForm({ ...form, votes_required: parseInt(e.target.value) })}
                className="flex-1" />
            </div>
            <p className="text-xs text-slate-500 mt-1">O eleitor pode misturar candidatos e brancos livremente, totalizando este número.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Candidatos (um por linha)</label>
            <textarea value={form.candidates} onChange={e => setForm({ ...form, candidates: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm" rows="6"
              placeholder="João da Silva&#10;Pedro Souza&#10;Carlos Mendes" />
            <p className="text-xs text-slate-500 mt-1">Até 10 candidatos por sessão.</p>
          </div>
          {form.id && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.is_active} onChange={e => setForm({ ...form, is_active: e.target.checked })} />
              <span className="text-sm">Sessão ativa</span>
            </label>
          )}
        </div>
        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="flex-1 px-4 py-2 border border-slate-300 rounded-lg">Cancelar</button>
          <button onClick={() => onSave(form)} className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg">Salvar</button>
        </div>
      </div>
    </div>
  )
}
