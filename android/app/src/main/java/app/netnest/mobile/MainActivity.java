package app.netnest.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RateRefreshPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
