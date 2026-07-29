import { useState, useEffect } from 'react'
import { Icon } from '../components/Icon'
import { supabase, ELECTION_ID } from '../lib/supabase'
import { getVoterToken } from '../lib/api'

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Geolocalização não suportada neste navegador.'))
    navigator.geolocation.getCurrentPosition(
      pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      err => {
        let m = 'Erro ao obter localização'
        if (err && err.code === 1) m = 'Permissão de localização negada. Habilite nas configurações do navegador para votar.'
        else if (err && err.code === 2) m = 'Localização indisponível no momento.'
        else if (err && err.code === 3) m = 'Tempo esgotado ao obter localização.'
        reject(new Error(m))
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  })
}

export default function VotingScreen({ election, session, onVoted, onAdminRequest, geoAlreadyDone, onGeoApproved }) {
  // Se geo_required for false OU se já foi aprovado em sessão anterior, vai direto para voto
  const initialStep = (!election.geo_required || geoAlreadyDone) ? 'vote' : 'location'
  const [step, setStep] = useState(initialStep)
  const [error, setError] = useState('')
  const [distance, setDistance] = useState(null)
  const [selected, setSelected] = useState([]) // array de candidate IDs ou "__blank__"
  const [submitting, setSubmitting] = useState(false)
  const [coords, setCoords] = useState(null)
  const [geoLoading, setGeoLoading] = useState(false)

  // Reset ao trocar de sessão: se geo_required for false, vai direto para voto
  useEffect(() => {
    setStep((!election.geo_required || geoAlreadyDone) ? 'vote' : 'location')
    setSelected([])
    setError('')
    setDistance(null)
    setCoords(null)
  }, [session.id])

  async function requestLocation() {
    setError('')
    setGeoLoading(true)
    try {
      const pos = await getCurrentPosition()
      setCoords(pos)
      // Se a eleição não tem local configurado, aceita qualquer localização
      if (election.location_lat == null || election.location_lng == null) {
        if (typeof onGeoApproved === 'function') onGeoApproved()
        setDistance(null)
        setStep('vote')
        return
      }
      const dist = calculateDistance(pos.lat, pos.lng, election.location_lat, election.location_lng)
      setDistance(Math.round(dist))
      if (dist <= election.location_radius) {
        if (typeof onGeoApproved === 'function') onGeoApproved()
        setStep('vote')
      } else {
        setError(`Você está a ${Math.round(dist)}m do local permitido. Raio máximo: ${election.location_radius}m.`)
      }
    } catch (e) {
      setError((e && e.message) || 'Não foi possível obter sua localização.')
    } finally {
      setGeoLoading(false)
    }
  }

  function continueWithoutLocation() {
    if (typeof onGeoApproved === 'function') onGeoApproved()
    setStep('vote')
  }

  const blankCount = selected.filter(s => s === '__blank__').length
  const candidateCount = selected.filter(s => s !== '__blank__').length
  const totalSelected = selected.length
  const required = session.votes_required

  function toggleCandidate(id) {
    setError('')
    if (selected.includes(id)) {
      setSelected(selected.filter(s => s !== id))
      return
    }
    if (totalSelected >= required) {
      setError(`Você já atingiu o total de ${required} votos. Remova algum para adicionar outro.`)
      setTimeout(() => setError(''), 3000)
      return
    }
    setSelected([...selected, id])
  }

  function toggleBlank() {
    setError('')
    if (totalSelected >= required) {
      setError(`Você já atingiu o total de ${required} votos.`)
      setTimeout(() => setError(''), 3000)
      return
    }
    setSelected([...selected, '__blank__'])
  }

  function removeBlankAt(idx) {
    const arr = [...selected]
    let count = -1
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === '__blank__') {
        count++
        if (count === idx) { arr.splice(i, 1); break }
      }
    }
    setSelected(arr)
  }

  async function submitVote() {
    setError('')
    if (totalSelected !== required) {
      setError(`Você deve completar exatamente ${required} votos no total.`)
      return
    }
    setSubmitting(true)
    try {
      const candidateIds = selected.filter(s => s !== '__blank__')
      const blankN = selected.filter(s => s === '__blank__').length
      const token = getVoterToken()
      const { data, error: rpcErr } = await supabase.rpc('submit_vote', {
        p_election_id: ELECTION_ID,
        p_session_id: session.id,
        p_voter_token: token,
        p_candidate_ids: candidateIds,
        p_blank_count: blankN,
        p_voter_lat: coords?.lat ?? null,
        p_voter_lng: coords?.lng ?? null
      })
      if (rpcErr) throw rpcErr
      if (data?.error) {
        const messages = {
          already_voted: 'Você já votou nesta sessão.',
          out_of_range: `Você está fora do raio permitido.`,
          wrong_count: `Quantidade incorreta de votos.`,
          location_required: 'Localização obrigatória para esta eleição.',
          invalid_candidate: 'Candidato inválido selecionado.',
          location_not_configured: 'Local de votação não configurado pelo administrador.'
        }
        throw new Error(messages[data.error] || data.error)
      }
      onVoted({ sessionId: session.id, result: data })
    } catch (e) {
      setError(e.message || 'Erro ao enviar o voto')
    } finally {
      setSubmitting(false)
    }
  }

  if (step === 'location') {
    return (
      <div className="min-h-screen gradient-bg p-4">
        <div className="max-w-2xl mx-auto pt-12">
          <div className="glass card-shadow rounded-2xl p-6 md:p-8 fade-in">
            <div className="text-center mb-6">
              <div className="bg-indigo-600 text-white w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-3">
                <Icon name="map" className="w-7 h-7" />
              </div>
              <h1 className="text-2xl font-bold text-slate-800">Verificação de Localização</h1>
              <p className="text-sm text-slate-500 mt-1">Sessão: {session.title}</p>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 p-4 rounded-lg mb-4 text-sm text-indigo-800">
              Para garantir a integridade da votação, precisamos confirmar que você está no local autorizado.
            </div>

            {error && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm mb-3">{error}</div>}
            {distance !== null && !error && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-3 rounded-lg text-sm mb-3">
                ✅ Localização confirmada (distância: {distance}m)
              </div>
            )}

            <button
              onClick={requestLocation}
              disabled={geoLoading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-lg font-semibold mb-2 disabled:opacity-60"
            >
              {geoLoading ? 'Obtendo localização...' : 'Permitir Localização e Iniciar Votação'}
            </button>

            <button onClick={continueWithoutLocation} className="w-full border border-slate-300 py-3 rounded-lg text-slate-700 hover:bg-slate-50">
              Continuar sem verificar localização
            </button>

            <div className="text-center mt-4">
              <button onClick={onAdminRequest} className="text-slate-400 hover:text-slate-700 text-xs underline">
                Acesso administrativo
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen gradient-bg p-4">
      <div className="max-w-2xl mx-auto pt-8">
        <div className="glass card-shadow rounded-2xl p-6 md:p-8 fade-in">
          <div className="text-center mb-6">
            <div className="bg-indigo-600 text-white w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-3">
              <Icon name="vote" className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-bold text-slate-800">{session.title}</h1>
            <p className="text-slate-500 mt-1">{election.name}</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg text-sm text-amber-800 mb-4">
            📋 Você deve preencher exatamente <b>{required} votos</b>. Pode misturar candidatos e brancos livremente.
          </div>

          {error && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm mb-3">{error}</div>}

          <div className="space-y-2 max-h-[28rem] overflow-y-auto mb-4">
            {session.candidates.map((c) => (
              <button
                key={c.id}
                onClick={() => toggleCandidate(c.id)}
                className={`w-full text-left p-4 rounded-lg border-2 transition flex items-center gap-3 ${selected.includes(c.id) ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300 bg-white'}`}
              >
                <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${selected.includes(c.id) ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'}`}>
                  {selected.includes(c.id) && <Icon name="check" className="w-4 h-4 text-white" />}
                </div>
                <span className="font-medium flex-1">{c.name}</span>
              </button>
            ))}

            <div className={`rounded-lg border-2 border-dashed p-3 ${blankCount > 0 ? 'border-slate-500 bg-slate-50' : 'border-slate-300 bg-white'}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className="font-medium italic text-slate-600 flex-1">Voto em Branco</span>
                <span className="text-xs text-slate-500">{blankCount}/{required} marcados</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {Array.from({ length: required }).map((_, idx) => {
                  const isMarked = idx < blankCount
                  return (
                    <button
                      key={idx}
                      onClick={() => isMarked ? removeBlankAt(idx) : toggleBlank()}
                      disabled={!isMarked && blankCount >= required}
                      className={`p-2 rounded border text-xs font-medium transition flex items-center justify-center gap-1 ${
                        isMarked ? 'border-slate-600 bg-slate-600 text-white' : 'border-slate-300 bg-white text-slate-500 hover:border-slate-400'
                      }`}
                    >
                      {isMarked && <Icon name="check" className="w-3 h-3" />}
                      Branco {idx+1}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="text-sm text-slate-600 text-center p-2 bg-slate-50 rounded-lg mb-4">
            Total: <b>{candidateCount + blankCount}/{required}</b>
            {candidateCount > 0 && <span> · {candidateCount} candidato(s)</span>}
            {blankCount > 0 && <span> · {blankCount} em branco</span>}
          </div>

          <div className="flex gap-2">
            <button onClick={() => { setSelected([]); setError('') }} className="flex-1 border border-slate-300 py-3 rounded-lg hover:bg-slate-50">
              Limpar
            </button>
            <button onClick={submitVote} disabled={submitting} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-lg font-semibold disabled:opacity-50">
              {submitting ? 'Enviando...' : 'Confirmar Voto'}
            </button>
          </div>

          <div className="text-center mt-4">
            <button onClick={onAdminRequest} className="text-slate-400 hover:text-slate-700 text-xs underline">
              Acesso administrativo
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
