using System.Globalization;
using UnityEngine;

public class WebcamBridge : MonoBehaviour
{
    [SerializeField] private Camera mainCamera;
    [SerializeField] private float playPlaneZ = 0f;

    public Vector3 WorldPos { get; private set; }
    public Vector2 NormalizedVelocity { get; private set; }
    public bool IsTracked { get; private set; }

    // Called from JS via unityInstance.SendMessage("WebcamBridge", "OnHandUpdate", payload)
    public void OnHandUpdate(string payload)
    {
        string[] parts = payload.Split(',');
        if (parts.Length < 5) return;

        float x = float.Parse(parts[0], CultureInfo.InvariantCulture);
        float y = float.Parse(parts[1], CultureInfo.InvariantCulture);
        float vx = float.Parse(parts[2], CultureInfo.InvariantCulture);
        float vy = float.Parse(parts[3], CultureInfo.InvariantCulture);
        IsTracked = parts[4] == "1";

        NormalizedVelocity = new Vector2(vx, -vy);

        float depth = Mathf.Abs(mainCamera.transform.position.z - playPlaneZ);
        Vector3 screenPoint = new Vector3(x * Screen.width, (1f - y) * Screen.height, depth);
        WorldPos = mainCamera.ScreenToWorldPoint(screenPoint);
    }
}
