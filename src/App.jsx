import { useState, useEffect, useRef } from 'react'
import { supabase, ELECTION_ID, ENV_STATUS, CONFIG_ERROR } from './lib/supabase'
import { getVoterToken, clearVoterToken } from './lib/api'
import { Icon } from './components/Icon'
import WelcomeScreen from './views/WelcomeScreen'
import VotingScreen from './views/VotingScreen'
import SessionDoneScreen from './views/SessionDoneScreen'
import FinalScreen from './views/FinalScreen'
import AdminLogin from './views/AdminLogin'
import AdminPanel from './views/AdminPanel'

function ConfigError({ message }) {
  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
      <div className="glass card-shadow rounded-2xl p-8 max-w-xl w-full fade-in">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-amber-100 p-3 rounded-xl">
            <Icon name="settings" className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Configuração necessária</h1>
            <p className="text-sm text-slate-500">O sistema ainda não foi configurado para produção</p>
          </div>
        </div>
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-lg text-sm mb-4">
          <p className="font-semibold mb-2">{message}</p>
          <p className="mt-3">Para hospedar este sistema na Vercel ou Netlify você precisa definir 3 variáveis de ambiente no painel da plataforma:</p>
          <ul className="list-disc ml-5 mt-2 space-y-1 font-mono text-xs">
            <li>VITE_SUPABASE_URL</li>
            <li>VITE_SUPABASE_ANON_KEY</li>
            <li>VITE_ELECTION_ID</li>
          </ul>
          <p className="mt-3">Consulte o <b>GUIA_INSTALACAO.pdf</b> (na pasta <code>docs/</code>) ou o README para o passo a passo completo.</p>
        </div>
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-medium">Diagnóstico técnico</summary>
          <div className="mt-2 space-y-1 font-mono bg-slate-100 p-3 rounded">
            <div>VITE_SUPABASE_URL: {ENV_STATUS.url ? '✅ configurado' : '❌ ausente'}</div>
            <div>VITE_SUPABASE_ANON_KEY: {ENV_STATUS.key ? '✅ configurado' : '❌ ausente'}</div>
            <div>VITE_ELECTION_ID: {ENV_STATUS.election ? '✅ configurado' : '❌ ausente'}</div>
          </div>
        </details>
      </div>
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center">
      <div className="text-white text-center">
        <div className="animate-spin w-12 h-12 border-4 border-white/30 border-t-white rounded-full mx-auto mb-4" />
        <p>Carregando...</p>
      </div>
    </div>
  )
}

function ErrorScreen({ error, onRetry }) {
  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
      <div className="glass card-shadow rounded-2xl p-8 max-w-md w-full text-center fade-in">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Icon name="x" className="w-8 h-8 text-red-600" />
        </div>
        <h1 className="text-xl font-bold text-slate-800 mb-2">Erro ao carregar</h1>
        <p className="text-slate-600 mb-4 text-sm">{error}</p>
        <button onClick={onRetry} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700">
          Tentar novamente
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const [screen, setScreen] = useState('loading')
  const [election, setElection] = useState(null)
  const [error, setError] = useState('')
  const [voterStatus, setVoterStatus] = useState({ completed: [], final_receipt: null })
  const [currentSessionIdx, setCurrentSessionIdx] = useState(0)
  const [lastVotedSessionId, setLastVotedSessionId] = useState(null)
  const [lastVotedResult, setLastVotedResult] = useState(null)
  const [finalReceipt, setFinalReceipt] = useState(null)
  // Geolocalização já aprovada nesta sessão de votação (entre sessões da mesma eleição)
  const [geoApproved, setGeoApproved] = useState(false)
  const [authOk, setAuthOk] = useState(() => sessionStorage.getItem('admin_auth') === '1')
  const tapCount = useRef(0)
  const tapTimer = useRef(null)

  // Carregamento inicial: APENAS uma vez no boot. Não reroda a cada troca de tela,
  // pois isso causava o bug "ao Salvar configuração a tela voltava para a inicial".
  useEffect(() => {
    if (screen === 'admin' || screen === 'adminLogin') return
    if (screen === 'configError' || screen === 'error') return
    if (!ENV_STATUS.ready) {
      setError(CONFIG_ERROR)
      setScreen('configError')
      return
    }
    if (screen === 'loading') {
      loadElection()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadElection() {
    try {
      setError('')
      const { data, error: rpcErr } = await supabase.rpc('get_public_election', {
        p_election_id: ELECTION_ID
      })
      if (rpcErr) throw rpcErr
      if (!data) throw new Error('Eleição não encontrada. Verifique se o seed foi executado no Supabase e se o VITE_ELECTION_ID está correto.')
      setElection(data)

      const token = getVoterToken()
      const { data: status, error: statusErr } = await supabase.rpc('get_voter_status', {
        p_election_id: ELECTION_ID,
        p_voter_token: token
      })
      if (statusErr) throw statusErr
      setVoterStatus(status || { completed: [], final_receipt: null })

      if (status?.final_receipt) {
        setScreen('final')
        setFinalReceipt(status.final_receipt)
        return
      }
      setScreen('welcome')
    } catch (e) {
      const msg = e?.message || 'Erro ao carregar a eleição'
      if (/fetch|network|failed|abort|invalid|timeout|invalid_api_key/i.test(msg)) {
        setError('Não foi possível conectar ao Supabase. Verifique se o VITE_SUPABASE_URL está correto, se o projeto Supabase está ativo e se a chave anon é válida.')
      } else {
        setError(msg)
      }
      setScreen('error')
    }
  }

  useEffect(() => {
    function syncHash() {
      if (window.location.hash === '#admin') {
        if (authOk) setScreen('admin')
        else setScreen('adminLogin')
      }
    }
    syncHash()
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [authOk])

  function handleSecretTap() {
    tapCount.current += 1
    if (tapTimer.current) clearTimeout(tapTimer.current)
    tapTimer.current = setTimeout(() => { tapCount.current = 0 }, 2500)
    if (tapCount.current >= 5) {
      tapCount.current = 0
      if (tapTimer.current) clearTimeout(tapTimer.current)
      openAdmin()
    }
  }

  function openAdmin() {
    if (authOk) setScreen('admin')
    else setScreen('adminLogin')
  }

  function handleAdminLogin(password) {
    setAuthOk(true)
    sessionStorage.setItem('admin_auth', '1')
    // Persistir senha em localStorage (não sessionStorage) para que sobreviva
    // ao reload e seja reconhecida em qualquer aba/sessão do navegador.
    if (password) {
      try { localStorage.setItem('admin_pwd', password) } catch {}
      try { sessionStorage.setItem('admin_pwd', password) } catch {}
    }
    setScreen('admin')
  }

  function handleAdminLogout() {
    setAuthOk(false)
    sessionStorage.removeItem('admin_auth')
    try { localStorage.removeItem('admin_pwd') } catch {}
    try { sessionStorage.removeItem('admin_pwd') } catch {}
    setScreen('welcome')
  }

  function handleStart() {
    // Reseta estado para nova sequência de votação
    setGeoApproved(false)
    setCurrentSessionIdx(0)
    setScreen('voting')
  }

  async function handleVoted({ sessionId, result }) {
    const newCompleted = [...voterStatus.completed, { session_id: sessionId, ...result }]
    setVoterStatus({ ...voterStatus, completed: newCompleted })
    setLastVotedSessionId(sessionId)
    setLastVotedResult(result)
    setScreen('sessionDone')
  }

  async function handleNextSession() {
    if (!election) return
    const remaining = election.sessions.filter(s => {
      return !voterStatus.completed.some(c => c.session_id === s.id)
    })
    const next = remaining[0]
    if (!next) {
      await handleFinalize()
      return
    }
    setCurrentSessionIdx(election.sessions.findIndex(s => s.id === next.id))
    // geAlreadyDone fica true entre sessões: só pede geolocalização na 1ª
    setGeoApproved(true)
    setScreen('voting')
  }

  async function handleFinalize() {
    try {
      const token = getVoterToken()
      const { data, error: rpcErr } = await supabase.rpc('finalize_election', {
        p_election_id: ELECTION_ID,
        p_voter_token: token
      })
      if (rpcErr) throw rpcErr
      if (data?.error) throw new Error(data.error)
      setFinalReceipt(data)
      setVoterStatus({ ...voterStatus, final_receipt: data })
      setScreen('final')
    } catch (e) {
      setError(e.message || 'Erro ao finalizar a votação')
      setScreen('error')
    }
  }

  if (screen === 'configError') return <ConfigError message={error} />
  if (screen === 'loading') return <LoadingScreen />
  if (screen === 'error') return <ErrorScreen error={error} onRetry={() => { setError(''); setScreen('loading') }} />

  if (screen === 'adminLogin') {
    return <AdminLogin onLogin={handleAdminLogin} onBack={() => setScreen('welcome')} />
  }

  if (screen === 'admin') {
    return <AdminPanel election={election} setElection={setElection} onLogout={handleAdminLogout} onDataChanged={loadElection} />
  }

  if (screen === 'welcome') {
    return (
      <WelcomeScreen
        election={election}
        voterStatus={voterStatus}
        onStart={handleStart}
        onAdminRequest={openAdmin}
        onSecretTap={handleSecretTap}
        onResetVoterToken={() => { clearVoterToken(); setScreen('loading') }}
      />
    )
  }

  if (screen === 'voting' && election) {
    const session = election.sessions[currentSessionIdx]
    return (
      <VotingScreen
        election={election}
        session={session}
        onVoted={handleVoted}
        onAdminRequest={openAdmin}
        geoAlreadyDone={geoApproved}
        onGeoApproved={() => setGeoApproved(true)}
      />
    )
  }

  if (screen === 'sessionDone' && election && lastVotedSessionId) {
    const session = election.sessions.find(s => s.id === lastVotedSessionId)
    return (
      <SessionDoneScreen
        session={session}
        result={lastVotedResult}
        isLast={voterStatus.completed.length >= election.sessions.length}
        onNext={handleNextSession}
        onFinalize={handleFinalize}
        onAdminRequest={openAdmin}
      />
    )
  }

  if (screen === 'final' && finalReceipt) {
    return (
      <FinalScreen
        election={election}
        receipt={finalReceipt}
        onAdminRequest={openAdmin}
        onReset={() => { clearVoterToken(); setScreen('loading') }}
      />
    )
  }

  return null
}
