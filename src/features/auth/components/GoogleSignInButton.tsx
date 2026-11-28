import { useEffect, useRef, useState } from 'react';

type GoogleIdentity = {
  initialize: (options: {
    client_id: string;
    ux_mode: 'popup';
    callback: (result: { credential?: string }) => void;
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      theme: 'outline';
      size: 'large';
      text: 'continue_with';
      locale: 'vi';
      click_listener: () => void;
    },
  ) => void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentity } };
  }
}

let loading: Promise<GoogleIdentity> | undefined;

function loadGoogleIdentity() {
  const sdk = window.google?.accounts?.id;
  if (sdk) return Promise.resolve(sdk);
  if (!loading) {
    loading = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      const fail = () => {
        script.remove();
        reject(new Error('Chưa kết nối được với Google. Hãy tải lại trang hoặc dùng email.'));
      };
      script.addEventListener('error', fail, { once: true });
      script.addEventListener(
        'load',
        () => {
          const id = window.google?.accounts?.id;
          if (id) resolve(id);
          else fail();
        },
        { once: true },
      );
      document.head.append(script);
    }).catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function GoogleSignInButton({
  clientId,
  pending,
  onStart,
  onCredential,
}: {
  clientId: string;
  pending: boolean;
  onStart: () => void;
  onCredential: (credential: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onStart, onCredential });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    callbacks.current = { onStart, onCredential };
  }, [onStart, onCredential]);
  useEffect(() => {
    const target = container.current;
    let active = true;
    void loadGoogleIdentity()
      .then((id) => {
        if (!target || !active) return;
        id.initialize({
          client_id: clientId,
          ux_mode: 'popup',
          callback: ({ credential }) => {
            if (active && credential) callbacks.current.onCredential(credential);
          },
        });
        id.renderButton(target, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          locale: 'vi',
          click_listener: () => callbacks.current.onStart(),
        });
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
      target?.replaceChildren();
    };
  }, [clientId]);
  return (
    <>
      <div ref={container} hidden={pending} />
      {(pending || status === 'loading') && (
        <p role="status">{pending ? 'Đang xác thực với Google…' : 'Đang tải đăng nhập Google…'}</p>
      )}
      {status === 'error' && (
        <p role="alert" className="field-error">
          Chưa kết nối được với Google. Hãy tải lại trang hoặc dùng email.
        </p>
      )}
    </>
  );
}
