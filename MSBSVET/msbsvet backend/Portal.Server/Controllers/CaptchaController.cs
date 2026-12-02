using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Portal.Business.Interface.Base;
using Portal.Entities;
using Portal.Entity;

namespace Portal.Server.Controllers
{
    [AllowAnonymous]
    [ApiController]
    [Route("api/[controller]")]
    public class CaptchaController : ControllerBase
    {
        private readonly IBase _baseWorker;

        public CaptchaController(IBase baseWorker)
        {
            _baseWorker = baseWorker;
        }

        [HttpGet("Generate")]
        public IActionResult Generate()
        {
            var result = _baseWorker.GenerateCaptcha();

            return result.Success
                ? Ok(result)
                : StatusCode(500, result);
        }

        [HttpPost("Verify")]
        public IActionResult Verify([FromBody] CaptchaRequest request)
        {
            return Ok(_baseWorker.VerifyCaptcha(request));
        }

        [HttpPost("Validate")]
        public IActionResult Validate([FromBody] CaptchaRequest request)
        {
            return Ok(_baseWorker.ValidateCaptcha(request));
        }
    }
}