package in.caffinogrand.api.support;

import com.jayway.jsonpath.JsonPath;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * A browser-like client for MockMvc: keeps a cookie jar (session and XSRF-TOKEN cookies) and, like
 * the real frontend, copies the XSRF-TOKEN cookie into the X-XSRF-TOKEN header on state-changing
 * requests.
 */
public class ApiClient {

    private final MockMvc mvc;
    private final Map<String, String> cookies = new LinkedHashMap<>();
    private String ip = "203.0.113.10";
    private boolean sendCsrf = true;

    public ApiClient(MockMvc mvc) {
        this.mvc = mvc;
    }

    public ApiClient fromIp(String ip) {
        this.ip = ip;
        return this;
    }

    public ApiClient withoutCsrf() {
        this.sendCsrf = false;
        return this;
    }

    public Map<String, String> cookies() {
        return cookies;
    }

    public Response get(String url) {
        return perform(MockMvcRequestBuilders.get(url).accept(MediaType.APPLICATION_JSON), false);
    }

    public Response post(String url, String json) {
        return perform(MockMvcRequestBuilders.post(url).contentType(MediaType.APPLICATION_JSON).content(json == null ? "{}" : json), true);
    }

    public Response post(String url, String json, Map<String, String> headers) {
        var builder = MockMvcRequestBuilders.post(url).contentType(MediaType.APPLICATION_JSON).content(json == null ? "{}" : json);
        headers.forEach(builder::header);
        return perform(builder, true);
    }

    public Response patch(String url, String json) {
        return perform(MockMvcRequestBuilders.patch(url).contentType(MediaType.APPLICATION_JSON).content(json), true);
    }

    public Response put(String url, String json) {
        return perform(MockMvcRequestBuilders.put(url).contentType(MediaType.APPLICATION_JSON).content(json), true);
    }

    public Response delete(String url) {
        return perform(MockMvcRequestBuilders.delete(url), true);
    }

    public Response perform(MockHttpServletRequestBuilder builder, boolean stateChanging) {
        if (stateChanging && sendCsrf && !cookies.containsKey("XSRF-TOKEN")) {
            get("/api/v1/auth/csrf");
        }
        if (stateChanging && sendCsrf) {
            builder.header("X-XSRF-TOKEN", cookies.get("XSRF-TOKEN"));
        }
        cookies.forEach((k, v) -> builder.cookie(new Cookie(k, v)));
        String clientIp = ip;
        builder.with(req -> {
            req.setRemoteAddr(clientIp);
            return req;
        });
        try {
            MockHttpServletResponse res = mvc.perform(builder).andReturn().getResponse();
            storeCookies(res.getHeaders("Set-Cookie"));
            return new Response(res.getStatus(), res.getContentAsString(StandardCharsets.UTF_8),
                    res.getHeaders("Set-Cookie"), res);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private void storeCookies(List<String> setCookies) {
        for (String header : setCookies) {
            String[] parts = header.split(";");
            String[] nv = parts[0].split("=", 2);
            String name = nv[0].trim();
            String value = nv.length > 1 ? nv[1].trim() : "";
            boolean delete = value.isEmpty() || header.toLowerCase().contains("max-age=0");
            if (delete) {
                cookies.remove(name);
            } else {
                cookies.put(name, value);
            }
        }
    }

    public record Response(int status, String body, List<String> setCookies, MockHttpServletResponse raw) {

        public <T> T json(String path) {
            return JsonPath.read(body, path);
        }

        public String errorCode() {
            return body.isEmpty() ? null : json("$.error.code");
        }

        public String header(String name) {
            return raw.getHeader(name);
        }
    }
}
