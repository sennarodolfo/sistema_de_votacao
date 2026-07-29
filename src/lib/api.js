// ============== IDENTIFICAÇÃO DO ELEITOR ==============
// Token opaco, gerado por sessão e persistido em localStorage.
// Não é fingerprint do dispositivo - é um token que identifica a
// "sessão de votação" do usuário naquele navegador. Se o usuário
// limpar os dados, pode votar novamente.
const TOKEN_KEY = 'voter_token'

function generateToken() {
  const arr = new Uint8Array(24)
  crypto.getRandomValues(arr)
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('')
}

export function getVoterToken() {
  let token = localStorage.getItem(TOKEN_KEY)
  if (!token) {
    token = generateToken()
    localStorage.setItem(TOKEN_KEY, token)
  }
  return token
}

export function clearVoterToken() {
  localStorage.removeItem(TOKEN_KEY)
}
