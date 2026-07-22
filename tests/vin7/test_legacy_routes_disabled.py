import sys
import unittest

from fastapi.testclient import TestClient

from api.index import app


class PublicRouteContainmentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app, raise_server_exceptions=False)

    def test_root_and_health_are_the_only_public_application_routes(self):
        expected = {"ok": True, "service": "fastapi"}

        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/").json(), expected)
        self.assertEqual(self.client.get("/api/py/health").status_code, 200)
        self.assertEqual(self.client.get("/api/py/health").json(), expected)

        schema = self.client.get("/openapi.json")
        self.assertEqual(schema.status_code, 200)
        self.assertEqual(set(schema.json()["paths"]), {"/", "/api/py/health"})

    def test_privileged_legacy_routes_are_not_registered(self):
        disabled_requests = (
            ("get", "/api/py/test-supabase"),
            ("post", "/api/py/process-image"),
            ("post", "/api/py/process-pdf"),
            ("post", "/api/py/rank/application/1"),
            ("post", "/api/py/rank/application/999999"),
        )

        for method, path in disabled_requests:
            with self.subTest(method=method, path=path):
                response = getattr(self.client, method)(path)
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response.json(), {"detail": "Not Found"})

    def test_entrypoint_does_not_import_privileged_or_legacy_runtimes(self):
        forbidden_modules = (
            "api.supabase_client",
            "api.image.pipeline",
            "api.pdf.pipeline",
            "api.services.ranking_service",
        )

        for module_name in forbidden_modules:
            with self.subTest(module_name=module_name):
                self.assertNotIn(module_name, sys.modules)

    def test_cross_origin_preflight_is_not_allowed(self):
        response = self.client.options(
            "/api/py/health",
            headers={
                "Origin": "https://untrusted.example.test",
                "Access-Control-Request-Method": "GET",
            },
        )

        self.assertEqual(response.status_code, 405)
        self.assertNotIn("access-control-allow-origin", response.headers)
        self.assertNotIn("access-control-allow-credentials", response.headers)


if __name__ == "__main__":
    unittest.main()
