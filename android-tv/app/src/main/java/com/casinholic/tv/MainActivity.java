package com.casinholic.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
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

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 36, 21));

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // sons du jeu sans geste préalable
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " CasinholicTV/1.0");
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
        immersive();
        load();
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
