package com.casinholic.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Casinholic pour Android TV : affiche l'écran principal (l'hôte) du jeu en plein écran dans une WebView.
 * Les joueurs rejoignent toujours avec leur téléphone en scannant le QR code affiché sur la TV.
 */
public class MainActivity extends Activity {
    private WebView web;
    private TextView splash;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastBack = 0;
    private boolean failed = false;
    private FrameLayout root;
    private SharedPreferences prefs;
    /**
     * Affichage 540p (profil « TV légère » de la page) : la WebView fait la moitié de l'écran dans chaque sens,
     * dessine dans une couche matérielle de cette taille, et Android l'agrandit ×2 d'un seul coup.
     * Quatre fois moins de pixels à composer pour Chrome : sur les petits boîtiers (Mali-G31…), c'est la
     * recomposition de tout l'écran en 1080p à chaque image animée qui faisait tomber les images/s.
     * La page garde la même mise en page CSS (elle s'affiche à l'échelle 0,5, voir index.html).
     */
    private volatile boolean lowRes;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        prefs = getSharedPreferences("casinholic", MODE_PRIVATE);
        lowRes = prefs.getBoolean("lowres", false);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 36, 21));

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // sons du jeu sans geste préalable
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL); // pas d'agrandissement auto du texte à l'échelle 0,5
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " CasinholicTV/1.0");
        web.addJavascriptInterface(new Bridge(), "CasinholicTV");
        web.setBackgroundColor(Color.rgb(7, 36, 21));
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (!failed) splash.setVisibility(View.GONE);
                web.requestFocus();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                showSplash("Impossible de joindre le casino…\nNouvel essai dans 5 secondes.\n\n(" + error.getDescription() + ")");
                failed = true;
                handler.postDelayed(MainActivity.this::load, 5000);
            }
        });

        splash = new TextView(this);
        splash.setGravity(Gravity.CENTER);
        splash.setTextColor(Color.rgb(232, 197, 106));
        splash.setTextSize(28);
        splash.setBackgroundColor(Color.rgb(7, 36, 21));

        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(splash, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol || b - t != ob - ot) root.post(this::applyRes);
        });
        immersive();
        applyRes(); // avant le chargement : la page doit naître à la bonne taille
        load();
    }

    /** Taille et échelle de la WebView selon le mode (540p agrandi ou pleine définition). */
    private void applyRes() {
        int w = root.getWidth(), h = root.getHeight();
        if (w == 0 || h == 0) {
            // pas encore mis en page : taille réelle de l'écran (l'appli est en plein écran)
            android.util.DisplayMetrics m = new android.util.DisplayMetrics();
            getWindowManager().getDefaultDisplay().getRealMetrics(m);
            w = m.widthPixels;
            h = m.heightPixels;
        }
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) web.getLayoutParams();
        if (lowRes) {
            lp.width = (w + 1) / 2;
            lp.height = (h + 1) / 2;
            web.setPivotX(0);
            web.setPivotY(0);
            web.setScaleX(w / (float) lp.width);
            web.setScaleY(h / (float) lp.height);
            web.setLayerType(View.LAYER_TYPE_HARDWARE, new Paint(Paint.FILTER_BITMAP_FLAG)); // agrandissement lissé
        } else {
            lp.width = FrameLayout.LayoutParams.MATCH_PARENT;
            lp.height = FrameLayout.LayoutParams.MATCH_PARENT;
            web.setScaleX(1);
            web.setScaleY(1);
            web.setLayerType(View.LAYER_TYPE_NONE, null);
        }
        web.setLayoutParams(lp);
    }

    /** Pont avec la page (window.CasinholicTV) : c'est elle qui choisit le mode, selon son profil de qualité. */
    private class Bridge {
        @JavascriptInterface
        public boolean isLowRes() {
            return lowRes;
        }

        /** Largeur de l'écran en pixels CSS pleine définition : la page s'y met en mode 540p. */
        @JavascriptInterface
        public int viewportWidth() {
            float d = getResources().getDisplayMetrics().density;
            int w = root.getWidth();
            if (w == 0) {
                android.util.DisplayMetrics m = new android.util.DisplayMetrics();
                getWindowManager().getDefaultDisplay().getRealMetrics(m);
                w = m.widthPixels;
            }
            return Math.round(w / d);
        }

        @JavascriptInterface
        public void setLowRes(boolean on) {
            if (on == lowRes) return;
            prefs.edit().putBoolean("lowres", on).apply();
            handler.post(() -> {
                lowRes = on;
                applyRes();
                web.reload();
            });
        }
    }

    private void load() {
        failed = false;
        // l'hébergement gratuit peut mettre jusqu'à une minute à se réveiller
        showSplash("CASINHOLIC\n\nOuverture du casino…\n(jusqu'à une minute si le serveur dormait)");
        web.loadUrl(BuildConfig.HOST_URL);
    }

    private void showSplash(String text) {
        splash.setText(text);
        splash.setVisibility(View.VISIBLE);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            // Retour : ferme d'abord le QR code agrandi ; sinon double appui pour quitter
            web.evaluateJavascript("(function(){var m=document.querySelector('.qr-modal');if(m){m.remove();return true}return false})()", value -> {
                if ("true".equals(value)) return;
                long now = System.currentTimeMillis();
                if (now - lastBack < 2000) finish();
                else {
                    lastBack = now;
                    Toast.makeText(this, "Appuie encore sur Retour pour quitter Casinholic", Toast.LENGTH_SHORT).show();
                }
            });
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        web.destroy();
        super.onDestroy();
    }
}
