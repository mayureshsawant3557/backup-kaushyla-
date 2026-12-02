
namespace Portal.Entity
{
    public class CaptchaEntity
    {
        public string CaptchaId { get; set; }
        public string Answer { get; set; }
        public int Attempts { get; set; }
        public bool IsConsumed { get; set; }
    }

    public class CaptchaRequest
    {
        public string CaptchaId { get; set; }
        public string Answer { get; set; }
    }

    public class CaptchaResponse
    {
        public bool Success { get; set; }
        public bool Valid { get; set; }
        public string Message { get; set; }
    }

    public class GenerateCaptchaResponse
    {
        public bool Success { get; set; }
        public string CaptchaId { get; set; }
        public string Question { get; set; }
        public int ExpiresIn { get; set; }
    }
}
