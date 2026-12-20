(() => {
  if (window.Auth) return;

  // ======================================================
  // CONFIGURAÇÕES
  // ======================================================

  const API_URL = "https://script.google.com/macros/s/AKfycbwjM2Vbrhbg3Lji-7uZ_wIu4RVN_7GJL1TeY1hdN4oqgiVCXkBJnbPKBdf6X2V5D-yP/exec";
  const CLIENT_ID = "860394426284-fo8mlc3ua543jmnkiajkbkk2vin2vvsh.apps.googleusercontent.com";

  const AVISO_REVISAO = "";
  const Auth = { somenteConsulta: !!AVISO_REVISAO };

  if (AVISO_REVISAO) {
    const mostrarAviso = () => {
      const aviso = document.createElement('div');
      aviso.textContent = AVISO_REVISAO;
      aviso.setAttribute('role', 'status');
      Object.assign(aviso.style, {
        position: 'fixed',
        top: 'env(safe-area-inset-top, 0)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '9999',
        padding: '.35rem .75rem',
        borderRadius: '0 0 .5rem .5rem',
        background: '#713f12',
        color: 'white',
        font: '600 .75rem system-ui',
        maxWidth: '90%',
        pointerEvents: 'none',
        textAlign: 'center'
      });
      document.body.appendChild(aviso);
    };
    if (document.body) mostrarAviso();
    else document.addEventListener('DOMContentLoaded', mostrarAviso, { once: true });
  }

  Auth.clearAuthStorage = function () {
    localStorage.removeItem('pages_integral_auth_email');
    localStorage.removeItem('pages_integral_auth_nome');
    localStorage.removeItem('pages_integral_auth_perfil');
    localStorage.removeItem('pages_integral_auth_pagina_inicial');
    localStorage.removeItem('pages_integral_auth_session');

    // Remove dados funcionais que poderiam permanecer visíveis após revogação.
    try {
      Object.keys(localStorage).forEach(key => {
        if (
          key.indexOf('pages_integral_agenda_cache_') === 0 ||
          key.indexOf('pages_integral_agenda_novidades_') === 0
        ) {
          localStorage.removeItem(key);
        }
      });
    } catch (_) {}
  };

  Auth.forceLogout = function (mensagem) {
    try {
      Auth.clearAuthStorage();
    } catch (_) {}

    // Limpeza adicional best-effort do cache offline da aplicação.
    try {
      if ('caches' in window) {
        caches.keys().then(keys => Promise.all(
          keys
            .filter(key => /^pages_integral_agenda-offline-/i.test(String(key || '')))
            .map(key => caches.delete(key))
        )).catch(() => {});
      }
    } catch (_) {}

    if (mensagem) {
      try { alert(mensagem); } catch (_) {}
    }

    try {
      window.location.href = 'index.html';
    } catch (_) {
      location.reload();
    }
  };

  // ======================================================
  // INICIALIZA GOOGLE OAUTH
  // ======================================================

  Auth.initGoogle = function () {
    if (typeof google === 'undefined' || !google.accounts || !google.accounts.id) {
      console.error('Google Identity Services não carregado');
      return;
    }

    google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: Auth.handleCredential
    });

    google.accounts.id.renderButton(
      document.getElementById('google-btn'),
      {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill'
      }
    );
  };

  // ======================================================
  // CALLBACK DO GOOGLE
  // ======================================================

  Auth.handleCredential = async function (response) {
    try {
      if (!response || !response.credential) {
        throw new Error('Credencial inválida do Google');
      }

      const payload = JSON.parse(atob(response.credential.split('.')[1]));
      const email = payload.email;

      if (!email) {
        throw new Error('E-mail não encontrado no token');
      }

      const params = new URLSearchParams();
      params.append('action', 'verificarUsuario');
      params.append('idToken', response.credential);

      const res = await fetch(API_URL, {
        method: 'POST',
        body: params
      });

      const data = await res.json();

      if (!data.ok || !data.user) {
        alert('Acesso não autorizado');
        return;
      }

      if (!data.sessionToken) {
        throw new Error('Sessão não retornada pelo backend');
      }
      if (Auth.somenteConsulta && data.somenteConsulta !== true) {
        throw new Error('A revisão exige uma sessão de consulta.');
      }

      const user = {
        email: data.user.email,
        nome: data.user.nome,
        perfil: data.user.perfil,
        paginaInicial: data.user.paginaInicial || data.user.pagina_inicial || 'menu'
      };

      localStorage.setItem('pages_integral_auth_email', user.email);
      localStorage.setItem('pages_integral_auth_nome', user.nome);
      localStorage.setItem('pages_integral_auth_perfil', user.perfil);
      localStorage.setItem('pages_integral_auth_pagina_inicial', user.paginaInicial);
      localStorage.setItem('pages_integral_auth_session', data.sessionToken);

      if (typeof onLoginSuccess === 'function') {
        onLoginSuccess(user);
      }

      if (typeof aplicarPermissoes === 'function') {
        aplicarPermissoes(user);
      }

    } catch (err) {
      console.error('Erro de autenticação:', err);
      alert('Erro ao autenticar. Verifique o console.');
    }
  };

  // ======================================================
  // API CALL PADRÃO (FRONTEND → APPS SCRIPT)
  // ======================================================

  Auth.apiCall = async function (action, payload = {}) {
    try {
      const sessionToken = localStorage.getItem('pages_integral_auth_session');

      if (!sessionToken) {
        throw new Error('Usuário não autenticado');
      }

      // Monta parâmetros como FORM (evita preflight CORS)
      const params = new URLSearchParams();
      params.append('action', action);
      params.append('sessionToken', sessionToken);

      Object.keys(payload).forEach(key => {
        if (payload[key] !== undefined && payload[key] !== null) {
          params.append(key, payload[key]);
        }
      });

      const res = await fetch(API_URL, {
        method: 'POST',
        body: params
      });

      if (!res.ok) {
        throw new Error('Erro de rede ao acessar API');
      }

      const data = await res.json();

      if (data.error) {
        throw new Error(data.error);
      }

      if (
        data &&
        data.sucesso === false &&
        (
          data.codigo === 'SESSAO_INVALIDA' ||
          data.codigo === 'SESSAO_EXPIRADA' ||
          data.codigo === 'SESSAO_REVOGADA' ||
          data.codigo === 'USUARIO_NAO_ENCONTRADO' ||
          data.codigo === 'USUARIO_INATIVO'
        )
      ) {
        Auth.forceLogout('Sua sessão foi encerrada. Faça login novamente.');
        const authErr = new Error(data.mensagem || 'Sessão inválida');
        authErr.name = 'AuthSessionError';
        authErr.code = data.codigo || 'SESSAO_INVALIDA';
        throw authErr;
      }

      return data;

    } catch (err) {
      console.error('[Auth.apiCall]', err);
      throw err;
    }
  };
  // ======================================================
  // LOGOUT
  // ======================================================

  Auth.logout = function () {
    Auth.clearAuthStorage();
    location.reload();
  };

  window.Auth = Auth;
})();
